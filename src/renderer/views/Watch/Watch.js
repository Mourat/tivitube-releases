import { defineComponent, markRaw } from 'vue'
import { isNavigationFailure, NavigationFailureType, useRoute } from 'vue-router'
import { mapActions } from 'vuex'
import shaka from 'shaka-player'
import FtShakaVideoPlayer from '../../components/FtShakaVideoPlayer/FtShakaVideoPlayer.vue'
import WatchVideoPlaylist from '../../components/WatchVideoPlaylist/WatchVideoPlaylist.vue'
import { formatNumber, getLocalesWithFallback, showToast } from '../../helpers/utils'
import { notePieceRefused } from '../../helpers/api/account-video'
import {
  getLocalVideoInfo,
  mapLocalLegacyFormat,
  parseLocalTextRuns,
  parseLocalWatchNextVideo
} from '../../helpers/api/local'
import { getFiles, getSabrData, getSabrFormats, hasSabr, loadSabrStart } from '../../helpers/player/sabr-start'
import { isConnectionLost, isForbidden, networkIsBack, noteFailure } from '../../helpers/player/connection-loss'
import { sortCaptions } from '../../helpers/player/utils'
import { MANIFEST_TYPE_SABR } from '../../helpers/player/SabrManifestParser'
import { useI18n } from 'vue-i18n'

/**
 * @typedef {{
 *   url: string,
 *   poToken: string,
 *   ustreamerConfig: string,
 *   clientInfo: {
 *     clientName: number,
 *     clientVersion: string,
 *     osName: string,
 *     osVersion: string
 *   },
 *   formats: import('googlevideo/shared-types').SabrFormat[],
 *   session?: import('../../helpers/player/SabrSchemePlugin').SabrSession the start of the video, loaded in advance
 * }} SabrData
 */

const MANIFEST_TYPE_DASH = 'application/dash+xml'
const MANIFEST_TYPE_HLS = 'application/x-mpegurl'
/** Nobody may be there any more when so much time has passed since the last key */
const AUTOPLAY_HOURS = 3
/** In seconds */
const NEXT_VIDEO_WAIT = 5

export default defineComponent({
  name: 'Watch',
  components: {
    'ft-shaka-video-player': FtShakaVideoPlayer,
    'watch-video-playlist': WatchVideoPlaylist
  },
  beforeRouteLeave: async function (to, from, next) {
    await this.leave()
    next()
  },
  setup: function () {
    const { t, locale } = useI18n()

    // The page can be left before it is unmounted
    return { t, currentLocale: locale, pageRoute: useRoute() }
  },
  data: function () {
    return {
      /**
       * When this video was opened once more after a failure
       * @type {{ id: string, at: number }[]}
       */
      reopenings: [],
      isLoading: true,
      firstLoad: true,
      videoPlayerLoaded: false,
      isLive: false,
      isUpcoming: false,
      isPostLiveDvr: false,
      upcomingTimeLeft: null,
      /** @type {'dash' | 'audio' | 'legacy'} */
      activeFormat: 'legacy',
      thumbnail: '',
      videoId: '',
      videoTitle: '',
      videoDescription: '',
      videoViewCount: 0,
      videoLikeCount: 0,
      videoLengthSeconds: 0,
      channelName: '',
      channelThumbnail: '',
      channelId: '',
      videoPublished: 0,
      /** @type {string|null} */
      manifestSrc: null,
      /** @type {(MANIFEST_TYPE_DASH|MANIFEST_TYPE_HLS|MANIFEST_TYPE_SABR)} */
      manifestMimeType: MANIFEST_TYPE_DASH,
      /** @type {SabrData | null} */
      sabrData: null,
      /** In its place when each format has an address of its own @type {ReturnType<typeof getFiles> | null} */
      files: null,
      loudness: undefined,
      legacyFormats: [],
      captions: [],
      /** @type {import('youtubei.js').Misc.Format[]} */
      hlsAudioMetadata: [],
      /** @type {'EQUIRECTANGULAR' | 'EQUIRECTANGULAR_THREED_TOP_BOTTOM' | 'MESH'| null} */
      vrProjection: null,
      recommendedVideos: [],
      watchingPlaylist: false,
      playlistId: '',
      playlistType: '',
      /** @type {number|null} */
      timestamp: null,
      // This should never be saved into history
      /** @type {number|null} */
      oneTimeTimestamp: null,
      playNextTimeout: null,
      blockVideoAutoplay: false,
      autoplayInterruptionTimeout: null,
      playabilityStatus: '',
      adEndTimeUnixMs: 0,

      // error handling/messages
      /** @type {string|null} */
      errorMessage: null,
      isFromAccount: false,
      videoGenreIsMusic: false,
      /** @type {Date|null} */
      streamingDataExpiryDate: null,
      currentPlaybackRate: 1,

      isReloadingView: false,
      /** Grows with every load, so that the answer about a video that the user has left is dropped */
      loadRun: 0,
    }
  },
  computed: {
    historyEntry: function () {
      return this.$store.getters.getHistoryCacheById[this.videoId]
    },
    autoplayEnabled: function () {
      return this.watchingPlaylist || this.$store.getters.getPlayNextVideo
    },
    /** The line above the description, for example "1.2M views  Dec 25, 2026" */
    videoMetrics: function () {
      const locales = getLocalesWithFallback(this.currentLocale)
      const date = this.videoPublished ? new Intl.DateTimeFormat(locales, { dateStyle: 'medium' }).format(this.videoPublished) : ''

      return [
        this.videoViewCount == null
          ? null
          : this.isLive
            ? this.t('Global.Counts.Watching Count', { count: formatNumber(this.videoViewCount) }, this.videoViewCount)
            : this.t('Global.Counts.View Count', { count: formatNumber(this.videoViewCount) }, this.videoViewCount),
        this.isLive ? `${this.t('Video.Started streaming on')} ${date}` : date
      ].filter(Boolean).join('  ')
    },
    /** Songs keep their own voice */
    canTranslate: function () {
      return !this.isLive && !this.isUpcoming && !this.videoGenreIsMusic
    },
    isShort: function () {
      return this.pageRoute.path.startsWith('/shorts/')
    },
    startTimeSeconds: function () {
      if (this.isLoading || this.isLive) {
        return null
      }

      if (this.oneTimeTimestamp !== null && this.oneTimeTimestamp < this.videoLengthSeconds) {
        return this.oneTimeTimestamp
      } else if (this.timestamp !== null && this.timestamp < this.videoLengthSeconds) {
        return this.timestamp
      } else if (this.historyEntry) {
        /** @type {number} */
        const watchProgress = this.historyEntry.watchProgress

        if (watchProgress > 0 && watchProgress < this.videoLengthSeconds - 2) {
          return watchProgress
        }
      }

      return null
    },

    canSaveWatchProgress() {
      if (this.isUpcoming || this.isLive) { return false }

      // `this.$refs.player?.hasLoaded` cannot be used in computed property
      return !this.isLoading
    },
  },
  watch: {
    async 'pageRoute.fullPath'() {
      await this.reloadView()
    },
  },
  created: function () {
    this.videoId = this.pageRoute.params.id
    this.activeFormat = 'dash'

    this.checkIfTimestamp()
  },
  mounted: function () {
    this.start()
  },
  unmounted: function () {
    // Nothing that still waits may open a video now
    this.loadRun++
  },
  methods: {
    async leave() {
      clearInterval(this.progressTimer)
      this.handleRouteChange()
      window.removeEventListener('beforeunload', this.saveWatchProgress)
      document.removeEventListener('keydown', this.resetAutoplayInterruptionTimeout)
      document.removeEventListener('click', this.resetAutoplayInterruptionTimeout)

      if (this.$refs.player) {
        await this.destroyPlayer()
      }
    },

    async reloadView() {
      // The user can leave a video that is still loading
      if (this.isReloadingView && this.pageRoute.params.id === this.videoId) { return }

      const run = ++this.loadRun
      try {
        this.isReloadingView = true

        await this.handleRouteChange()

        if (this.$refs.player) {
          await this.destroyPlayer()
        }
        if (run !== this.loadRun) { return }

        // react to route changes...
        this.videoId = this.pageRoute.params.id
        this.resetVideoState()

        this.firstLoad = true
        this.videoPlayerLoaded = false
        this.activeFormat = 'dash'

        this.checkIfTimestamp()
        this.checkIfPlaylist()

        await this.getVideoInformationLocal()
      } finally {
        if (run === this.loadRun) { this.isReloadingView = false }
      }
    },

    resetVideoState: function () {
      this.isLoading = true
      this.isLive = false
      this.isUpcoming = false
      this.isPostLiveDvr = false
      this.upcomingTimeLeft = null
      this.thumbnail = ''
      this.videoTitle = ''
      this.videoDescription = ''
      this.videoViewCount = 0
      this.videoLikeCount = 0
      this.videoLengthSeconds = 0
      this.channelName = ''
      this.channelThumbnail = ''
      this.channelId = ''
      this.videoPublished = 0
      this.manifestSrc = null
      this.manifestMimeType = MANIFEST_TYPE_DASH
      this.sabrData = null
      this.files = null
      this.loudness = undefined
      this.legacyFormats = []
      this.captions = []
      this.vrProjection = null
      this.recommendedVideos = []
      this.playabilityStatus = ''
      this.adEndTimeUnixMs = 0
      this.errorMessage = null
      this.videoGenreIsMusic = false
      this.streamingDataExpiryDate = null
    },

    start() {
      this.checkIfPlaylist()

      this.getVideoInformationLocal()

      document.removeEventListener('keydown', this.resetAutoplayInterruptionTimeout)
      document.removeEventListener('click', this.resetAutoplayInterruptionTimeout)
      document.addEventListener('keydown', this.resetAutoplayInterruptionTimeout)
      document.addEventListener('click', this.resetAutoplayInterruptionTimeout)

      window.addEventListener('beforeunload', this.saveWatchProgress)
      clearInterval(this.progressTimer)
      this.progressTimer = setInterval(() => {
        // A TV that is switched off tells nothing
        const progress = this.getWatchedProgress()
        if (progress > 0 && progress !== this.lastTimedProgress) {
          this.lastTimedProgress = progress
          this.saveWatchProgress()
        }
      }, 5000)
      this.resetAutoplayInterruptionTimeout()
    },

    getVideoInformationLocal: async function () {
      if (this.firstLoad) {
        this.isLoading = true
      }

      const run = this.loadRun
      try {
        const videoInfo = await getLocalVideoInfo(this.videoId)
        if (run !== this.loadRun) { return }

        const { info: result, poToken, clientInfo, adEndTimeUnixMs, isFromAccount } = videoInfo
        this.isFromAccount = !!isFromAccount
        this.signatureTimestamp = videoInfo.signatureTimestamp

        const playabilityStatus = result.playability_status
        this.playabilityStatus = playabilityStatus.status

        if (playabilityStatus.status === 'LOGIN_REQUIRED' &&
            (playabilityStatus.error_screen?.reason?.text === 'Private video' || playabilityStatus.reason === 'Private video')) {
          // Private videos cannot be played in FreeTube, as they require to be logged as the owner of the video
          // so there is no point continuing, it will always fail
          this.errorMessage = this.t('Video.Private')
          this.isLoading = false
          return
        }

        // The apostrophe is intentionally that one (char code 8217), because that is the one YouTube uses
        const BOT_MESSAGE = 'Sign in to confirm you’re not a bot'
        const blockText = this.$store.getters.getSignedIn ? this.t('Video.IP block') : this.t('App.Sign in to watch')

        if (playabilityStatus.status === 'LOGIN_REQUIRED' && !result.primary_info && playabilityStatus.reason === BOT_MESSAGE) {
          // Full captcha page, nothing usable was returned
          throw new Error(blockText)
        }

        this.adEndTimeUnixMs = adEndTimeUnixMs

        this.recommendedVideos = result.watch_next_feed
          ?.filter((item) => {
            return item.type === 'CompactVideo' ||
              (item.type === 'LockupView' && (item.content_type === 'VIDEO' || item.content_type === 'STATION'))
          })
          .map(parseLocalWatchNextVideo).filter(_ => _)
          // place watched recommended videos last
          .sort(this.sortWatchedVideosLast) ?? []

        // YouTube is asked in English, so the other title can be a translation of the author's own
        const localisedTitle = result.primary_info?.title.text?.trim()
        this.videoTitle = result.basic_info.title?.trim() || localisedTitle
        const isTranslated = localisedTitle != null && localisedTitle !== this.videoTitle
        const shownViewCount = result.primary_info?.view_count?.original_view_count
        // For a live stream only the shown number is right: how many people watch it now. It is 1 when the channel hides it.
        this.videoViewCount = result.basic_info.is_live
          ? (shownViewCount > 1 ? shownViewCount : null)
          : result.basic_info.view_count ?? shownViewCount ?? null

        this.channelId = result.basic_info.channel_id ?? result.secondary_info?.owner?.author.id
        this.channelName = result.basic_info.author ?? result.secondary_info?.owner?.author.name

        const owner = result.secondary_info?.owner
        // A video of several channels has a stack of pictures instead of one
        this.channelThumbnail = (owner?.author.best_thumbnail ?? owner?.avatar_stack?.avatars[0]?.image[0])?.url ?? ''

        this.videoGenreIsMusic = result.basic_info.category === 'Music'

        if (result.page[0].microformat?.publish_date) {
          // `result.page[0].microformat.publish_date` example value: `2023-08-12T08:59:59-07:00`
          this.videoPublished = Date.parse(result.page[0].microformat.publish_date)
        } else {
          // text date Jan 1, 2000, not as accurate but better than nothing
          this.videoPublished = Date.parse(result.primary_info?.published) || 0
        }

        if (result.secondary_info?.description.runs && !(isTranslated && result.basic_info.short_description)) {
          try {
            this.videoDescription = parseLocalTextRuns(result.secondary_info.description.runs, undefined, { looseChannelNameDetection: true })
          } catch (error) {
            console.error('Failed to extract the localised description, falling back to the standard one.', error, JSON.stringify(result.secondary_info.description.runs))
            this.videoDescription = result.basic_info.short_description
          }
        } else {
          this.videoDescription = result.basic_info.short_description
        }

        this.thumbnail = result.basic_info.thumbnail?.[0].url ?? `https://i.ytimg.com/vi/${this.videoId}/maxresdefault.jpg`
        this.videoLikeCount = isNaN(result.basic_info.like_count) ? 0 : result.basic_info.like_count

        this.isLive = !!result.basic_info.is_live
        this.isUpcoming = !!result.basic_info.is_upcoming
        this.isPostLiveDvr = !!result.basic_info.is_post_live_dvr

        this.hlsAudioMetadata = []
        this.loudness = result.player_config?.audio_config?.loudness_db ??
          result.streaming_data?.adaptive_formats.find(format => format.has_audio && !format.is_drc && !format.is_vb)?.loudness_db

        const isDrmProtected = result.streaming_data?.adaptive_formats.some(format => format.drm_families || format.drm_track_type)

        if (playabilityStatus.status === 'UNPLAYABLE' || playabilityStatus.status === 'LOGIN_REQUIRED' || isDrmProtected) {
          if (playabilityStatus.error_screen?.offer_id === 'sponsors_only_video') {
            // Members-only videos can only be watched while logged into a Google account that is a paid channel member
            // so there is no point trying again, it will always fail
            this.errorMessage = this.t('Video.MembersOnly')
            this.isLoading = false
            return
          } else if (playabilityStatus.reason === 'Sign in to confirm your age' || (result.has_trailer && result.getTrailerInfo() === null)) {
            // Age-restricted videos can only be watched while logged into a Google account that is age-verified
            // so there is no point trying again, it will always fail
            this.errorMessage = this.t('Video.AgeRestricted')
            this.isLoading = false
            return
          } else if (isDrmProtected) {
            // DRM protected videos (e.g. movies) cannot be played in FreeTube,
            // as they require the proprietary and closed source Wideview CDM which is understandably not included in standard Electron builds
            this.errorMessage = this.t('Video.DRMProtected')
            this.isLoading = false
            return
          }

          let errorText

          if (playabilityStatus.reason === BOT_MESSAGE || playabilityStatus.reason === 'Please sign in') {
            errorText = blockText
          } else {
            errorText = `[${playabilityStatus.status}] ${playabilityStatus.reason}`

            const subreason = playabilityStatus.error_screen?.subreason?.text
            if (subreason) {
              errorText += `: ${subreason}`
            }
          }

          throw new Error(errorText)
        }

        if ((this.isLive || this.isPostLiveDvr) && !this.isUpcoming) {
          if (result.streaming_data.dash_manifest_url) {
            this.manifestSrc = result.streaming_data.dash_manifest_url
            this.manifestMimeType = MANIFEST_TYPE_DASH
          } else {
            this.manifestSrc = result.streaming_data.hls_manifest_url
            this.manifestMimeType = MANIFEST_TYPE_HLS

            this.hlsAudioMetadata = result.streaming_data.adaptive_formats
              .filter((format) => format.mime_type.startsWith('audio/mp4'))
          }

          this.streamingDataExpiryDate = result.streaming_data.expires

          if (this.activeFormat === 'legacy') {
            this.activeFormat = 'dash'
          }
        } else if (this.isUpcoming) {
          const upcomingTimestamp = result.basic_info.start_timestamp

          if (upcomingTimestamp) {
            const now = new Date()
            let upcomingTimeLeft = upcomingTimestamp - now

            // Convert from ms to second to minute
            upcomingTimeLeft = (upcomingTimeLeft / 1000) / 60
            let timeUnit = 'minute'

            // Youtube switches to showing time left in minutes at 120 minutes remaining
            if (upcomingTimeLeft > 120) {
              upcomingTimeLeft /= 60
              timeUnit = 'hour'
            }

            if (timeUnit === 'hour' && upcomingTimeLeft > 24) {
              upcomingTimeLeft /= 24
              timeUnit = 'day'
            }

            // Value after decimal not to be displayed
            // e.g. > 2 days = display as `2 days`
            upcomingTimeLeft = Math.floor(upcomingTimeLeft)

            // Displays when less than a minute remains
            // Looks better than `Premieres in x seconds`
            if (upcomingTimeLeft < 1) {
              this.upcomingTimeLeft = this.t('Video.Published.In less than a minute').toLowerCase()
            } else {
              const locales = getLocalesWithFallback(this.currentLocale)
              // TODO a I18n entry for time format might be needed here
              this.upcomingTimeLeft = new Intl.RelativeTimeFormat(locales).format(upcomingTimeLeft, timeUnit)
            }
          } else {
            this.upcomingTimeLeft = null
          }
        }

        if ((!this.isUpcoming && !this.isLive && !this.isPostLiveDvr) || (this.isUpcoming && this.playabilityStatus === 'OK')) {
          this.videoLengthSeconds = result.basic_info.duration
          if (result.streaming_data) {
            this.streamingDataExpiryDate = result.streaming_data.expires

            if (result.streaming_data.formats.length > 0) {
              this.legacyFormats = result.streaming_data.formats.map(mapLocalLegacyFormat)
            }

            if (result.captions) {
              const captionTracks = result.captions?.caption_tracks?.map((caption) => {
                const url = new URL(caption.base_url)
                url.searchParams.set('fmt', 'vtt')

                return {
                  id: caption.vss_id,
                  url: url.toString(),
                  label: caption.name.text,
                  language: caption.language_code,
                  mimeType: 'text/vtt'
                }
              }) ?? []

              if (captionTracks.length > 0) {
                const languagesSet = new Set([this.currentLocale, this.currentLocale.split('-')[0]])

                // special cases
                switch (this.currentLocale) {
                  case 'nn':
                  case 'nb-NO':
                    // according to https://en.wikipedia.org/wiki/List_of_ISO_639-1_codes
                    // "no" is the macro language for "nb" and "nn"
                    languagesSet.add('no')
                    break
                  case 'he':
                    // according to https://en.wikipedia.org/wiki/List_of_ISO_639-1_codes
                    // "iw" is the old/original code for Hewbrew, these days it's "he"
                    languagesSet.add('iw')
                    break
                }

                if (!captionTracks.some(captionTrack => languagesSet.has(captionTrack.language))) {
                  const translatedCaptionTrack = this.getTranslatedLocaleCaption(result.captions, languagesSet)

                  if (translatedCaptionTrack) {
                    captionTracks.push(translatedCaptionTrack)
                  }
                }
              }

              this.captions = sortCaptions(captionTracks)
            }
          } else {
            // video might be region locked or something else. This leads to no formats being available
            showToast(
              this.t('This video is unavailable because of missing formats. This can happen due to country unavailability.'),
              7000
            )
            this.handleVideoEnded()
            return
          }

          if (result.streaming_data?.adaptive_formats.length > 0) {
            this.vrProjection = result.streaming_data.adaptive_formats
              .find(format => {
                return format.has_video &&
                  typeof format.projection_type === 'string' &&
                  format.projection_type !== 'RECTANGULAR'
              })
              ?.projection_type ?? null

            if (hasSabr(result)) {
              this.manifestSrc = this.createLocalSabrManifest(result, poToken, clientInfo)
              this.manifestMimeType = MANIFEST_TYPE_SABR
            } else if (
              result.streaming_data.adaptive_formats[0]?.url ||
              result.streaming_data.adaptive_formats[0]?.signature_cipher ||
              result.streaming_data.adaptive_formats[0]?.cipher
            ) {
              const manifest = await this.createLocalDashManifest(result)
              if (run !== this.loadRun) { return }

              this.manifestSrc = manifest
              this.manifestMimeType = MANIFEST_TYPE_DASH
              this.files = markRaw(getFiles(result))
            } else {
              this.manifestSrc = null
              this.noteLegacyOnly()
              this.enableLegacyFormat()
            }
          } else {
            this.manifestSrc = null
            this.noteLegacyOnly()
            this.enableLegacyFormat()
          }
        }

        if (this.activeFormat === 'legacy' && (this.isLive || this.isPostLiveDvr || this.legacyFormats.length === 0)) {
          // Legacy wanted as default but unavailable
          showToast(this.t('Change Format.Legacy formats are not available for this video'))
          this.handleActiveFormatUnavailable()
        }

        this.isLoading = false
      } catch (err) {
        console.error(err)
        if (run !== this.loadRun) { return }

        this.isLoading = false

        this.errorMessage = err.message || err.toString()
      }
    },

    addToHistory: function (watchProgress) {
      const videoData = {
        videoId: this.videoId,
        title: this.videoTitle,
        author: this.channelName,
        authorId: this.channelId,
        published: this.videoPublished,
        description: this.videoDescription,
        viewCount: this.videoViewCount,
        lengthSeconds: this.videoLengthSeconds,
        watchProgress: watchProgress,
        timeWatched: Date.now(),
        isLive: false,
        type: 'video',
      }

      this.updateHistory(videoData)
    },

    saveWatchProgress() {
      if (!this.canSaveWatchProgress) { return }
      if (!this.$refs.player?.hasLoaded) { return }

      const currentTime = this.getWatchedProgress()
      const payload = {
        videoId: this.videoId,
        watchProgress: currentTime
      }
      this.updateWatchProgress(payload)
      this.reportToAccount(currentTime)
    },

    /**
     * Adds the video to the history of the account
     * shortcut: the last seconds before leaving are not told, tell them when the position there must be exact
     * @param {number} currentTime
     */
    reportToAccount(currentTime) {
      // Without it YouTube does not take the time. shortcut: a video from the phone is not in the history of the account
      if (!this.$store.getters.getSignedIn || !this.signatureTimestamp) { return }

      const last = this.reportedProgress?.videoId === this.videoId ? this.reportedProgress.time : null
      const wasSeekedBack = last !== null && currentTime < last
      if (last !== null && !wasSeekedBack && currentTime - last < 20) { return }

      this.reportedProgress = { videoId: this.videoId, time: currentTime }
      window.ftElectron.reportWatched(
        this.videoId, last === null || wasSeekedBack ? 0 : last, currentTime, this.videoLengthSeconds, this.signatureTimestamp
      )
    },

    /**
     * @param {{ videoId: string }} a
     * @param {{ videoId: string }} b
     */
    sortWatchedVideosLast: function (a, b) {
      const aWasWatched = this.isRecommendedVideoWatched(a.videoId)
      const bWasWatched = this.isRecommendedVideoWatched(b.videoId)

      if (aWasWatched && !bWasWatched) {
        return 1
      } else if (!aWasWatched && bWasWatched) {
        return -1
      } else {
        return 0
      }
    },

    isRecommendedVideoWatched: function (videoId) {
      return Object.hasOwn(this.$store.getters.getHistoryCacheById, videoId)
    },

    handleVideoLoaded: function () {
      // Only used one time = remove after use
      this.oneTimeTimestamp = null

      // will trigger again if you switch formats or change legacy quality
      // Check isUpcoming to avoid marking upcoming videos as watched if the user has only watched the trailer
      if (!this.videoPlayerLoaded && !this.isUpcoming) {
        this.videoPlayerLoaded = true

        this.addToHistory(this.timestamp || (this.historyEntry?.watchProgress ?? 0))
      }
    },

    checkIfPlaylist: function () {
      if (this.pageRoute.query == null) {
        this.watchingPlaylist = false
        return
      }

      this.playlistId = this.pageRoute.query.playlistId

      if (this.playlistId == null || this.playlistId.length === 0) {
        this.playlistType = ''
        this.watchingPlaylist = false
        return
      }

      this.playlistType = this.pageRoute.query.playlistType
      this.watchingPlaylist = true
    },

    checkIfTimestamp: function () {
      const oneTimeTimestamp = parseInt(this.pageRoute.query.oneTimeTimestamp)
      this.oneTimeTimestamp = isNaN(oneTimeTimestamp) || oneTimeTimestamp < 0 ? null : oneTimeTimestamp

      const timestamp = parseInt(this.pageRoute.query.timestamp)
      this.timestamp = isNaN(timestamp) || timestamp < 0 ? null : timestamp
    },

    enableDashFormat: function () {
      if (this.activeFormat === 'dash') {
        return
      }

      if (this.manifestSrc === null) {
        showToast(this.t('Change Format.Dash formats are not available for this video'))
        return
      }

      this.activeFormat = 'dash'
    },

    enableLegacyFormat: function () {
      if (this.activeFormat === 'legacy') {
        return
      }

      if (this.isLive || this.isPostLiveDvr || this.legacyFormats.length === 0) {
        showToast(this.t('Change Format.Legacy formats are not available for this video'))
        return
      }

      this.activeFormat = 'legacy'
    },

    enableAudioFormat: function () {
      if (this.activeFormat === 'audio') {
        return
      }

      if (this.manifestSrc === null ||
        ((this.isLive || this.isPostLiveDvr) &&
        // The WEB HLS manifests only contain combined audio and video files, so we can't do audio only
        // The IOS HLS manifests have audio-only streams
          this.manifestMimeType === MANIFEST_TYPE_HLS && !this.manifestSrc.includes('/demuxed/1'))) {
        showToast(this.t('Change Format.Audio formats are not available for this video'))
        return
      }

      this.activeFormat = 'audio'
    },

    handlePlayerEnded: function () {
      this.handleVideoEnded()
    },

    handleVideoEnded: function () {
      if (this.isShort) {
        this.$refs.player.setCurrentTime(0)
        this.$refs.player.play()
        return
      }

      this.saveWatchProgress()
      if (!this.autoplayEnabled) {
        return
      }

      if (this.blockVideoAutoplay) {
        showToast(this.t('Autoplay Interruption Timer', AUTOPLAY_HOURS, { autoplayInterruptionIntervalHours: AUTOPLAY_HOURS }), 3_600_000)
        this.resetAutoplayInterruptionTimeout()
        return
      }

      if (this.watchingPlaylist && this.$refs.watchVideoPlaylist?.shouldStopDueToPlaylistEnd) {
        // Let `watchVideoPlaylist` handle end of playlist, no countdown needed
        this.$refs.watchVideoPlaylist.playNextVideo()
        return
      }

      let nextVideoId = null
      if (!this.watchingPlaylist) {
        nextVideoId = this.recommendedVideos[0]?.videoId
        if (!nextVideoId) {
          return
        }
      }

      this.playNextTimeout = setTimeout(() => {
        const player = this.$refs.player

        if (player?.isPaused()) {
          if (this.watchingPlaylist) {
            this.$refs.watchVideoPlaylist.playNextVideo()
          } else {
            this.$router.push({
              path: `/watch/${nextVideoId}`
            })
            showToast(this.t('Playing Next Video'))
          }
        }
        this.playNextTimeout = null
      }, NEXT_VIDEO_WAIT * 1000)

      if (NEXT_VIDEO_WAIT > 0) {
        // No countdown for 0s interval
        showToast(
          ({ remainingMs }) => {
            const countDownTimeLeftInSecond = remainingMs / 1000
            return this.t('Playing Next Video Interval', { nextVideoInterval: countDownTimeLeftInSecond }, countDownTimeLeftInSecond)
          },
          // So that we don't see last countdown text like 0/N
          NEXT_VIDEO_WAIT * 1000,
          this.abortAutoplayCountdown,
        )
      }
    },

    // Skip to the next video if in a playlist
    // else next recommended video if autoplay enabled
    handleSkipToNext: function () {
      if (this.watchingPlaylist) {
        this.$refs.watchVideoPlaylist?.playNextVideo()
      } else if (this.recommendedVideos.length > 0) {
        this.$router.push({
          path: `/watch/${this.recommendedVideos[0].videoId}`
        })
        showToast(this.t('Playing Next Video'))
      }
    },

    // Skip to the previous video in a playlist
    handleSkipToPrev: function () {
      this.$refs.watchVideoPlaylist?.playPreviousVideo()
    },

    abortAutoplayCountdown: function (hideToast = false) {
      clearTimeout(this.playNextTimeout)
      this.playNextTimeout = null

      if (!hideToast) {
        showToast(this.t('Canceled next video autoplay'))
      }
    },

    handleRouteChange: function () {
      this.abortAutoplayCountdown(true)
      this.saveWatchProgress()
    },

    /**
     * @param {import('shaka-player/dist/shaka-player.ui').default.util.Error} error
     */
    handlePlayerError: function (error) {
      // the error is logged to the console inside the player so we don't have to do it here

      const { Code } = shaka.util.Error

      if (error.code === Code.HTTP_ERROR) {
        if (this.isLive && error.data[1]?.message === 'Failed to fetch' && !navigator.onLine) {
          // Internet connection was lost, do nothing on our side as
          // shaka-player will keep trying until the internet connection returns and resume playback automatically when it does
          return
        }
      } else if (error.code === Code.BAD_HTTP_STATUS) {
        switch (error.data[1]) {
          case 429:
            this.saveWatchProgress()

            this.errorMessage = '[BAD_HTTP_STATUS: 429] Ratelimited'
            return
          case 403:
            // The addresses of a video belong to one IP address, and another VPN server has another
            if (this.activeFormat === 'dash' && this.reopenAfterFailure(error)) { return }
            this.saveWatchProgress()

            if (new Date() > this.streamingDataExpiryDate) {
              this.errorMessage = '[BAD_HTTP_STATUS: 403] YouTube watch session expired. Please reopen this video.'
              return
            }

            this.errorMessage = this.$store.getters.getSignedIn
              ? this.t('App.Video blocked', { code: this.isFromAccount ? '403-A' : '403' })
              : this.t('App.Sign in to watch')
            return
        }
      } else if (error.code === Code.VIDEO_ERROR) {
        if (this.activeFormat === 'legacy') {
          if (new Date() > this.streamingDataExpiryDate) {
            this.saveWatchProgress()

            this.errorMessage = '[VIDEO_ERROR] YouTube watch session expired. Please reopen this video.'
            return
          }
        }
      }

      this.handleActiveFormatUnavailable(error)
    },

    noteLegacyOnly() {
      if (this.legacyFormats.length === 0) { return }
      noteFailure({ video: this.videoId, time: 0, then: 'YouTube gives 360p' })
      showToast(this.t('App.YouTube gives 360p'))
    },

    /**
     * A new session with YouTube, at the same place of the video. Not more than one in 5 minutes, one more without the account when
     * YouTube refuses the pieces, or three when nothing answered: 360p would not come either then
     * @param {import('shaka-player/dist/shaka-player.ui').default.util.Error} [error]
     * @returns {boolean} whether the video is opened again
     */
    reopenAfterFailure(error) {
      const isLost = !!error && isConnectionLost(error)
      this.reopenings = this.reopenings.filter(({ id, at }) => id === this.videoId && Date.now() - at < 300_000)
      const tried = this.reopenings.length
      const again = isForbidden(error)
        ? notePieceRefused({ fromAccount: this.isFromAccount, tried })
        : tried < (isLost ? 3 : 1)
      noteFailure({
        video: this.videoId,
        time: Math.round(this.getTimestamp()),
        code: error?.code,
        sabr: !!this.sabrData,
        account: this.isFromAccount,
        reason: String(error?.data?.[1]?.message ?? error?.data?.[1]),
        then: again ? 'reopened' : 'gave up'
      })
      if (again) {
        this.reopenings.push({ id: this.videoId, at: Date.now() })
        if (isLost) { this.reopenWhenConnected([0, 5, 20][tried]) } else { this.reopen() }
      }
      return again
    },

    /** @param {number} seconds to wait at least */
    async reopenWhenConnected(seconds) {
      const run = this.loadRun
      showToast(this.t('App.No connection'))
      await networkIsBack(seconds, () => run !== this.loadRun)
      if (run === this.loadRun) { this.reopen() }
    },

    /** @param {import('shaka-player/dist/shaka-player.ui').default.util.Error} [error] */
    handleActiveFormatUnavailable: function(error) {
      if (this.isLive || this.isPostLiveDvr) {
        // live streams don't have legacy formats, so only switch between dash and audio

        if (this.activeFormat === 'dash') {
          console.error('Unable to play DASH formats. Reverting to audio formats...')
          this.enableAudioFormat()
        } else {
          console.error('Unable to play audio formats. Reverting to DASH formats...')
          this.enableDashFormat()
        }
      } else {
        // loop through formats DASH -> legacy -> audio -> DASH

        switch (this.activeFormat) {
          case 'dash':
            // One bad session with YouTube, and the video would stay at 360p
            if (this.reopenAfterFailure(error)) { break }
            console.error('Unable to play DASH formats. Reverting to legacy formats...')
            showToast(this.t('App.Full quality failed', { code: error?.code }), 7000)
            this.enableLegacyFormat()
            break
          case 'legacy':
            console.error('Unable to play legacy formats. Reverting to audio formats...')
            this.enableAudioFormat()
            break
          case 'audio':
            console.error('Unable to play audio formats. Reverting to DASH formats...')
            this.enableDashFormat()
            break
        }
      }
    },

    /**
     * @param {import('youtubei.js').YT.VideoInfo} videoInfo
     * @param {boolean} includeThumbnails
     */
    createLocalDashManifest: async function (videoInfo, includeThumbnails = false) {
      const xmlData = await videoInfo.toDash({
        manifest_options: {
          include_thumbnails: includeThumbnails,
        },
      })

      return `data:application/dash+xml;charset=UTF-8,${encodeURIComponent(xmlData)}`
    },

    /**
     * @param {import('youtubei.js').IParsedResponse} videoInfo
     * @param {string} poToken
     * @param {SabrData['clientInfo']} clientInfo
     */
    createLocalSabrManifest: function (videoInfo, poToken, clientInfo) {
      const startsAtZero = this.oneTimeTimestamp === null && this.timestamp === null &&
        !(this.historyEntry?.watchProgress > 0)
      if (this.activeFormat === 'dash' && startsAtZero) {
        // The page and the player take a while to appear
        loadSabrStart({ info: videoInfo, poToken, clientInfo })
          .catch(error => console.warn('The start of the video did not load', error))
      }
      this.sabrData = getSabrData(videoInfo, poToken, clientInfo)

      /** @type {import('../../helpers/player/SabrManifestParser').SabrManifest} */
      const sabrManifest = {
        ...getSabrFormats(videoInfo),
        captions: this.captions
      }

      return `data:${MANIFEST_TYPE_SABR},${encodeURIComponent(JSON.stringify(sabrManifest))}`
    },

    /**
     * @param {import('youtubei.js').YTNodes.PlayerCaptionsTracklist} captions
     * @param {Set<string>} userLanguages
     * @returns {null|{ url: string, label: string, language: string, mimeType: string, isAutotranslated: boolean }}
     */
    getTranslatedLocaleCaption: function (captions, userLanguages) {
      // check if we can translate to the users language
      const translationLanguage = captions.translation_languages.find(language => userLanguages.has(language.language_code))

      let translationName, translationCode
      // otherwise just fallback to the FreeTube display language and hope that YouTube will be able to handle it
      if (!translationLanguage) {
        translationName = this.t('Locale Name')
        translationCode = userLanguages.values().next().value
      } else {
        translationName = translationLanguage.language_name.text
        translationCode = translationLanguage.language_code
      }

      let trackToTranslate

      const autoGeneratedCaptionTrack = captions.caption_tracks.find(track => track.kind === 'asr')
      if (autoGeneratedCaptionTrack) {
        // Check if there is a user uploaded caption track in the language of the video, as that is more trustworthy than auto-generated captions
        const userUploadedCaptionTrack = captions.caption_tracks.find(track => track.kind !== 'asr' && track.language_code === autoGeneratedCaptionTrack.language_code)

        // Fallback to the auto-generated track if there is no user uploaded one that matches the video language
        trackToTranslate = userUploadedCaptionTrack ?? autoGeneratedCaptionTrack
      } else {
        // if there is no auto-generated track choose the first translatable track
        trackToTranslate = captions.caption_tracks.find(track => track.is_translatable) ?? captions.caption_tracks[0]
      }

      const url = new URL(trackToTranslate.base_url)
      // Requesting fmt=vtt with the tlang parameter set returns HTTP 429 errors, but requesting srt instead seems to work
      url.searchParams.set('fmt', 'srt')
      url.searchParams.set('tlang', translationCode)

      const label = this.t('Video.Player.TranslatedCaptionTemplate', {
        language: translationName,
        originalLanguage: trackToTranslate.name.text
      })

      return {
        id: `${trackToTranslate.vss_id}.${translationCode}`,
        url: url.toString(),
        label,
        language: translationCode,
        mimeType: 'text/srt',
        isAutotranslated: true
      }
    },

    getWatchedProgress: function () {
      const player = this.$refs.player

      if (!this.isLoading && player?.hasLoaded) {
        return player.getCurrentTime()
      }

      return 0
    },

    getTimestamp: function () {
      return Math.floor(this.getWatchedProgress())
    },

    resetAutoplayInterruptionTimeout() {
      clearTimeout(this.autoplayInterruptionTimeout)
      this.autoplayInterruptionTimeout = setTimeout(() => { this.blockVideoAutoplay = true }, AUTOPLAY_HOURS * 3_600_000)
      this.blockVideoAutoplay = false
    },

    updatePlaybackRate(newRate) {
      this.currentPlaybackRate = newRate
    },

    destroyPlayer: async function() {
      await this.$refs.player.destroyPlayer()
    },

    async saveWatchProgressForReload() {
      const timestamp = this.getTimestamp()
      if (timestamp > 0) {
        // Reload at the middle should restart at current timestamp
        try {
          await this.$router.replace({
            path: this.pageRoute.path,
            query: { ...this.pageRoute.query, oneTimeTimestamp: timestamp },
          })
        } catch (failure) {
          if (isNavigationFailure(failure, NavigationFailureType.duplicated)) {
            // Already on route with same timestamp, allow reloadView to run instead
          } else {
            throw failure
          }
        }
      }
    },

    async onSabrReloadRequested() {
      showToast(this.t('Video.Watch.Opening the video again'))
      await this.reopen()
    },

    async reopen() {
      await this.saveWatchProgressForReload()
      await this.reloadView()
    },

    ...mapActions([
      'updateHistory',
      'updateWatchProgress',
    ])
  }
})
