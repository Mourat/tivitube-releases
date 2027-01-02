<template>
  <div
    class="watch"
    :class="{ shorts: isShort, hasPanel: panel !== null, hasControls: isShown }"
    data-column
  >
    <div class="screen">
      <img
        v-if="isShort ? !videoPlayerLoaded : isWaiting"
        class="cover"
        :src="isShort ? getShortPicture(videoId) : knownVideo.picture"
        alt=""
        @load="replaceGreyPicture"
      >
      <ft-shaka-video-player
        v-if="!isLoading && (!isUpcoming || playabilityStatus === 'OK') && !errorMessage"
        ref="player"
        :manifest-src="manifestSrc"
        :manifest-mime-type="manifestMimeType"
        :sabr-data="sabrData"
        :loudness="loudness"
        :legacy-formats="legacyFormats"
        :start-time="startTimeSeconds"
        :captions="captions"
        :hls-audio-metadata="hlsAudioMetadata"
        :format="activeFormat"
        :thumbnail="isShort ? '' : thumbnail"
        :video-id="videoId"
        :vr-projection="vrProjection"
        :is-short="isShort"
        :current-playback-rate="currentPlaybackRate"
        :delay-load-until-unix="adEndTimeUnixMs"
        @error="handlePlayerError"
        @loaded="handleLoaded"
        @ended="handleEnd"
        @playback-rate-updated="updatePlaybackRate"
        @player-reload-requested="onSabrReloadRequested"
      />
    </div>
    <!-- What the list has shown about the video, and the places of the buttons -->
    <div
      v-if="isWaiting && !isShown"
      class="controls waiting"
      aria-busy="true"
    >
      <header>
        <h1 dir="auto">
          {{ knownVideo.title }}
        </h1>
        <p dir="auto">
          {{ knownVideo.views }}
        </p>
      </header>
      <span class="bar grey" />
      <div class="buttons">
        <span class="round grey" />
        <span class="pill grey" />
        <span class="pill grey" />
        <span class="space" />
        <span
          v-for="i in 3"
          :key="i"
          class="round grey"
        />
        <span class="space" />
        <span
          v-for="i in 4"
          :key="i"
          class="round grey"
        />
      </div>
    </div>
    <!-- The end of a video -->
    <div
      v-if="offer"
      class="end"
      data-row
    >
      <div
        class="others"
        data-column
      >
        <Card
          v-for="video in offer.others"
          :key="video.videoId"
          :item="video"
          kind="video"
        />
      </div>
      <!-- It starts by itself -->
      <div
        ref="upNext"
        class="upNext"
        data-column
      >
        <strong>{{ t('App.TV.Starts in', { seconds: offer.left }) }}</strong>
        <Card
          :item="offer.video"
          kind="video"
          :playlist-id="offer.isOfPlaylist ? playlistId : ''"
        />
        <button
          class="round"
          type="button"
          :aria-label="t('App.TV.Cancel')"
          @click="refuseOffer"
        >
          <FontAwesomeIcon :icon="['fas', 'xmark']" />
        </button>
      </div>
    </div>
    <div
      v-if="hasNoVideo"
      class="message"
      data-column
    >
      {{ errorMessage || `${t('Video.Premieres')} ${upcomingTimeLeft ?? ''}` }}
      <button
        class="pill"
        type="button"
        @click="reloadView"
      >
        {{ t('App.Retry') }}
      </button>
    </div>
    <!-- Only knows the order of the playlist -->
    <watch-video-playlist
      v-if="watchingPlaylist"
      ref="watchVideoPlaylist"
      :playlist-id="playlistId"
      :playlist-type="playlistType"
      :video-id="videoId"
    />

    <ShortsControls
      v-if="isShort"
      :is-paused="isPaused"
      :title="videoTitle"
      :channel="channel"
      :likes="shortLikes"
      :get-video="() => $refs.player?.hasLoaded && $refs.player.getVideo()"
      :like-status="likeStatus"
      :progress="time.duration ? time.position / time.duration : 0"
      :video-id="videoId"
      @toggle="togglePlay"
      @move="moveShort"
      @rate="rate"
      @describe="panel = 'description'"
      @more="panel = 'more'"
      @look="likeStatus === null && readLikeStatus()"
    />
    <div
      v-else
      v-show="isShown && !panel && !hasNoVideo"
      ref="controls"
      class="controls"
      :class="{ isList }"
      data-column
      @focusin="isList = !!$event.target.closest('.next')"
    >
      <header>
        <h1 dir="auto">
          {{ videoTitle || knownVideo.title }}
        </h1>
        <p dir="auto">
          {{ isLoading ? knownVideo.views : [channelName, videoMetrics].filter(Boolean).join(' • ') }}
        </p>
      </header>
      <div class="times">
        <span>{{ formatTime(time.position) }}</span>
        <span>{{ isLive ? t('Video.Live') : formatTime(time.duration) }}</span>
      </div>
      <button
        class="bar"
        type="button"
        :aria-label="t('App.Position')"
        @click="togglePlay"
      >
        <span
          class="loaded"
          :style="{ inlineSize: percent(time.buffered) }"
        />
        <span
          class="played"
          :style="{ inlineSize: percent(time.position) }"
        />
        <span
          v-for="{ uuid, startTime, endTime } in sponsorSegments"
          :key="uuid"
          class="sponsor"
          :style="{ insetInlineStart: percent(startTime), inlineSize: percent(endTime - startTime) }"
        />
        <span
          class="knob"
          :style="{ insetInlineStart: percent(time.position) }"
        />
      </button>
      <div
        class="buttons"
        data-row
      >
        <button
          class="round"
          type="button"
          :aria-label="t('App.TV.To channel')"
          @click="$router.push(`/channel/${channelId}`)"
        >
          <img
            v-if="channelThumbnail"
            :src="channelThumbnail"
            alt=""
          >
        </button>
        <button
          class="pill"
          type="button"
          @click="panel = 'description'"
        >
          {{ t('App.Description') }}
        </button>
        <SubscribeButton :channel="channel" />
        <span class="space" />
        <button
          v-if="watchingPlaylist"
          class="round"
          type="button"
          :aria-label="t('App.Previous video')"
          @click="handleSkipToPrev"
        >
          <FontAwesomeIcon :icon="['fas', 'step-backward']" />
        </button>
        <button
          class="round play"
          type="button"
          :aria-label="isPaused ? t('App.Play') : t('App.Pause')"
          @click="togglePlay"
        >
          <FontAwesomeIcon :icon="['fas', isPaused ? 'play' : 'pause']" />
        </button>
        <button
          class="round"
          type="button"
          :aria-label="t('App.Next video')"
          @click="handleSkipToNext"
        >
          <FontAwesomeIcon :icon="['fas', 'step-forward']" />
        </button>
        <span class="space" />
        <button
          v-for="{ status, icon, label } in rates"
          :key="status"
          class="round"
          type="button"
          :aria-label="label"
          :aria-pressed="likeStatus === status"
          @click="rate(status)"
        >
          <FontAwesomeIcon :icon="['fas', likeStatus === status ? `${icon}-filled` : icon]" />
        </button>
        <button
          class="round"
          type="button"
          :aria-label="t('App.Save')"
          @click="openLists"
        >
          <FontAwesomeIcon :icon="['fas', 'yt-bookmark']" />
        </button>
        <button
          v-if="canTranslate"
          class="round"
          type="button"
          :aria-label="t('App.Voice-over')"
          @click="panel = 'voice'"
        >
          <FontAwesomeIcon :icon="['fas', 'yt-translate']" />
        </button>
        <button
          class="round"
          type="button"
          :aria-label="t('App.Settings')"
          @click="panel = 'settings'"
        >
          <FontAwesomeIcon :icon="['fas', 'yt-gear']" />
          <span
            v-if="mark"
            class="mark"
          >{{ mark }}</span>
        </button>
      </div>
      <div
        class="next"
        :style="{ '--line': nextLine }"
        data-grid="3"
        @focusin="nextLine = Math.floor([...$event.currentTarget.children].indexOf($event.target) / 3)"
      >
        <Card
          v-for="video in recommendedVideos"
          :key="video.videoId"
          :item="video"
          :kind="video.isShort ? 'short' : 'video'"
        />
      </div>
    </div>

    <Panel
      v-if="panel"
      :key="panel"
      :title="panelTitle"
      :options="panelOptions"
      @close="closePanel"
    >
      <template
        v-if="panel === 'description'"
        #default
      >
        <button
          class="description"
          type="button"
          @keydown.up.down="scrollDescription"
        >
          <strong dir="auto">{{ videoTitle }}</strong>
          <span>{{ videoMetrics }}</span>
          <span dir="auto">{{ videoDescription }}</span>
        </button>
      </template>
    </Panel>
  </div>
</template>

<script>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { getCurrentInstance } from 'vue'

import Watch from '../renderer/views/Watch/Watch'
import Card from './Card.vue'
import Panel from './Panel.vue'
import ShortsControls from './ShortsControls.vue'
import SubscribeButton from './SubscribeButton.vue'

import { blockChannel, canBlockChannel, getLikeStatus, markNotInterested, setLikeStatus } from '../renderer/helpers/api/account'
import { getKnownLikeStatus } from '../renderer/helpers/api/like-status'
import { getShortPicture, replaceGreyPicture } from '../renderer/helpers/api/shorts'
import { findShort } from '../renderer/helpers/api/shorts-feed'
import { getKnownVideo } from '../renderer/helpers/known-videos'
import { qualityMark, qualityOf } from '../renderer/helpers/player/shown-quality'
import { deduplicateAudioTracks } from '../renderer/helpers/player/utils'
import { getLanguageName, getOtherVoice, getVoiceLanguage, LIVE_VOICE, SPOKEN, VOICES } from '../renderer/helpers/player/voice-languages'
import { useVoiceOver } from '../renderer/helpers/player/voice-over'
import { formatDurationAsTimestamp, formatNumber, showToast } from '../renderer/helpers/utils'
import { focusIn } from './focus'
import { closeWithBack } from './navigation'
import { chooseNext, noteOpened } from './next-video'
import { loadLists } from './playlists'
import { sponsorOption, voiceOptions, voiceStatus } from './settings'

const HIDE_AFTER = 4000
/** Seconds until the next video starts */
const NEXT_AFTER = 10
const SEEK_STEP = 10
/** Only the last place of a held arrow is asked for: every one costs a request */
const SEEK_PAUSE = 400
const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]

/** The video itself comes from Watch.js, the controls are here */
export default {
  name: 'WatchPage',
  components: { Card, FontAwesomeIcon, Panel, ShortsControls, SubscribeButton },
  extends: Watch,
  // The router does not look for it in Watch.js
  beforeRouteLeave: Watch.beforeRouteLeave,
  setup(props, context) {
    const { proxy } = getCurrentInstance()
    const voice = useVoiceOver(() => proxy.$refs.player?.getVideo(), () => proxy.videoTitle, () => proxy.isLive ? null : proxy.sabrData ?? proxy.files)
    return { ...Watch.setup(props, context), voice, getShortPicture, replaceGreyPicture }
  },
  data: () => ({
    isShown: false,
    /** The remote is in the videos below the buttons */
    isList: false,
    nextLine: 0,
    isPaused: false,
    /** @type {null | 'settings' | 'quality' | 'captions' | 'audio' | 'voice' | 'voiceFrom' | 'voiceTo' | 'speed' | 'description' | 'lists' | 'more'} */
    panel: null,
    lists: [],
    time: { position: 0, duration: 0, buffered: 0 },
    /** The quality of the picture right now */
    mark: '',
    /** Only for this video: many videos are in Russian already @type {'off' | 'yandex' | 'live'} */
    voiceMode: 'off',
    /** The language of the video, empty when Yandex has to find it out. Also only for this video */
    voiceFrom: '',
    /** Only for this video, when it is in the usual language of the voice */
    voiceInto: '',
    /** Of the player, asked again when a panel opens */
    tracks: { qualities: [], quality: 0, isAuto: false, captions: [], audio: [] },
    sponsorSegments: [],
    /** The next video and the seconds until it starts @type {{ video: object, isOfPlaylist: boolean, left: number, others: object[] } | null} */
    offer: null,
    /** @type {'LIKE' | 'DISLIKE' | 'INDIFFERENT' | null} null: not asked for yet */
    likeStatus: null
  }),
  computed: {
    hasNoVideo() { return !this.isLoading && !!(this.errorMessage || (this.isUpcoming && this.playabilityStatus !== 'OK')) },
    knownVideo() { return getKnownVideo(this.videoId) },
    /** The video has no picture of its own yet */
    isWaiting() { return !this.isShort && !this.hasNoVideo && !this.videoPlayerLoaded },
    channel() { return { id: this.channelId, name: this.channelName, thumbnail: this.channelThumbnail } },
    shortLikes() { return this.videoLikeCount ? formatNumber(this.videoLikeCount, { notation: 'compact' }) : '' },
    rates() {
      return [
        { status: 'LIKE', icon: 'yt-thumb-up', label: this.t('App.Like') },
        { status: 'DISLIKE', icon: 'yt-thumb-down', label: this.t('App.Dislike') }
      ]
    },
    panelTitle() {
      return {
        settings: this.t('App.Settings'),
        quality: this.t('App.TV.Quality'),
        captions: this.t('App.TV.Captions'),
        audio: this.t('App.TV.Audio track'),
        voice: this.t('App.Voice-over'),
        voiceFrom: this.t('App.Voice-over from'),
        voiceTo: this.t('App.Voice-over to'),
        speed: this.t('App.TV.Speed'),
        description: this.t('App.Description'),
        lists: this.t('App.Save to'),
        more: this.t('App.TV.More')
      }[this.panel]
    },
    voiceTo() { return this.voiceInto || getVoiceLanguage(this.$store.getters.getVoiceOverLanguage, this.$i18n.locale) },
    voiceChoice() { return [this.voiceMode, this.voiceFrom, this.voiceTo] },
    panelOptions() {
      const { qualities, quality, isAuto, captions, audio } = this.tracks
      const back = (action, panel = 'settings') => () => {
        action()
        this.panel = panel
      }
      const nameOf = (language) => language ? getLanguageName(language, this.$i18n.locale) : this.t('App.Voice-over detect')
      const more = (panel, label, note, icon) => ({ label, note, icon, hasMore: true, choose: () => { this.panel = panel } })
      const auto = `${this.t('App.TV.Auto')}${isAuto && quality ? ` (${quality}p)` : ''}`

      switch (this.panel) {
        case 'settings':
          return [
            qualities.length > 0 && more('quality', this.t('App.TV.Quality'), isAuto ? auto : `${quality}p`, 'sliders'),
            this.canTranslate && more('voice', this.t('App.Voice-over'), voiceStatus(this.voice.state), 'yt-translate'),
            captions.length > 0 && more('captions', this.t('App.TV.Captions'), captions.find(({ active }) => active)?.label ?? this.t('App.TV.Off'), 'message'),
            audio.length > 1 && more('audio', this.t('App.TV.Audio track'), audio.find(({ active }) => active)?.label, 'yt-audio'),
            !this.isLive && more('speed', this.t('App.TV.Speed'), this.speedName(this.currentPlaybackRate), 'gauge'),
            sponsorOption()
          ].filter(Boolean)
        case 'quality':
          return [0, ...qualities].map(value => ({
            label: value ? `${value}p` : auto,
            isChosen: isAuto ? value === 0 : value === quality,
            choose: back(() => this.$refs.player.setQuality(value))
          }))
        case 'captions':
          return [null, ...captions].map(track => ({
            label: track ? track.label || track.language : this.t('App.TV.Off'),
            isChosen: track ? track.active : !captions.some(({ active }) => active),
            choose: back(() => this.$refs.player.getPlayer().selectTextTrack(track))
          }))
        case 'audio':
          return audio.map(track => ({
            label: track.label || track.language,
            isChosen: track.active,
            choose: back(() => this.$refs.player.getPlayer().selectAudioTrack(track))
          }))
        case 'speed':
          return SPEEDS.map(speed => ({
            label: this.speedName(speed),
            isChosen: speed === this.currentPlaybackRate,
            choose: back(() => { this.$refs.player.getVideo().playbackRate = speed })
          }))
        case 'voice':
          return [
            ...voiceOptions(this.voiceMode, this.voiceTo, voiceStatus(this.voice.state), (mode) => { this.voiceMode = mode }),
            more('voiceFrom', this.t('App.Voice-over from'), nameOf(this.voiceFrom), 'language'),
            more('voiceTo', this.t('App.Voice-over to'), nameOf(this.voiceTo), 'language'),
            this.voice.state.needsAccount && { label: this.t('App.Yandex sign in'), icon: 'yt-translate', hasMore: true, choose: () => this.$router.push('/yandex') }
          ].filter(Boolean)
        case 'voiceFrom':
          return ['', ...SPOKEN].map(language => ({
            label: nameOf(language),
            isChosen: language === this.voiceFrom,
            choose: back(() => this.setSpokenLanguage(language), 'voice')
          }))
        case 'voiceTo':
          return VOICES.map(language => ({
            label: nameOf(language),
            isChosen: language === this.voiceTo,
            choose: back(() => this.setVoiceLanguage(language), 'voice')
          }))
        case 'lists':
          return this.lists
        case 'more':
          return [
            { label: this.t('App.Dislike'), icon: this.likeStatus === 'DISLIKE' ? 'yt-thumb-down-filled' : 'yt-thumb-down', choose: () => { this.panel = null; this.rate('DISLIKE') } },
            { label: this.t('App.Save to'), icon: 'yt-bookmark', hasMore: true, choose: this.openLists },
            { label: this.t('App.Not interested'), icon: 'yt-not-interested', choose: () => this.leaveShort(markNotInterested) },
            canBlockChannel(this.videoId) && { label: this.t('App.Do not recommend channel'), icon: 'circle-xmark', choose: () => this.leaveShort(blockChannel) }
          ].filter(Boolean)
        default:
          return []
      }
    }
  },
  watch: {
    videoId() {
      this.opened()
      this.voiceMode = 'off'
      this.voiceFrom = ''
      this.voiceInto = ''
      this.voice.stop()
      this.likeStatus = getKnownLikeStatus(this.videoId) ?? null
      this.sponsorSegments = []
      this.nextLine = 0
      this.panel = null
      this.hide()
    },
    /** Once, also when one press changes the voice and the language */
    voiceChoice([mode, from, to]) { this.voice.start({ videoId: this.videoId, duration: this.videoLengthSeconds, from, to }, mode) },
    panel(panel) {
      if (panel === 'settings') { this.readTracks() }
      this.stay()
    },
    hasNoVideo(hasNoVideo) { if (hasNoVideo) { this.hide() } }
  },
  mounted() {
    this.opened()
    this.likeStatus = getKnownLikeStatus(this.videoId) ?? null
    window.addEventListener('keydown', this.handleKey, { capture: true })
    window.addEventListener('keyup', this.dropKey, { capture: true })
    this.clock = setInterval(this.readTime, 250)
  },
  beforeUnmount() {
    window.removeEventListener('keydown', this.handleKey, { capture: true })
    window.removeEventListener('keyup', this.dropKey, { capture: true })
    clearInterval(this.clock)
    this.dropOffer()
    clearTimeout(this.hideTimer)
    clearTimeout(this.seekTimer)
    this.hide()
    this.voice.stop()
  },
  methods: {
    // #region The remote

    /** Before src/tv/focus.js. Without the controls the arrows belong to the video @param {KeyboardEvent} event */
    handleKey(event) {
      // Who looks around gets the whole time again
      if (this.offer) {
        this.offer.left = NEXT_AFTER
        return
      }
      if (this.panel || this.hasNoVideo || document.querySelector('.cardMenu')) { return }
      this.stay()

      const step = { ArrowLeft: -SEEK_STEP, ArrowRight: SEEK_STEP }[event.key]
      const isOnBar = document.activeElement?.classList.contains('bar')
      if (this.isShort || (this.isShown && !(step && isOnBar))) { return }

      if (step) {
        event.preventDefault()
        this.seek(step)
      } else if (['ArrowUp', 'ArrowDown', 'Enter'].includes(event.key)) {
        event.preventDefault()
        if (event.repeat) { return }
        if (event.key === 'Enter') { this.togglePlay() }
        this.show(event.key === 'ArrowUp' ? '.bar' : '.play')
      }
    },

    /** The key that has shown the controls must not press the button that has the focus now. @param {KeyboardEvent} event */
    dropKey(event) {
      if (event.key === 'Enter' && this.isOpening) {
        this.isOpening = false
        event.stopImmediatePropagation()
      }
    },

    /** @param {string} place that gets the focus */
    async show(place = '.play') {
      if (this.isShort) { return }
      if (!this.isShown) {
        this.isShown = true
        this.stopBack = closeWithBack(this.goBack)
        if (this.likeStatus === null) { this.readLikeStatus() }
        this.sponsorSegments = this.$refs.player?.getSponsorSegments() ?? []
        this.readTime()
        await this.$nextTick()
        focusIn(this.$refs.controls?.querySelector(place))
      }
      this.stay()
    },

    goBack() {
      this.hide()
      // Behind the controls there is only the last picture
      if (this.$refs.player?.getVideo()?.ended) { window.tivitubeBack() }
    },

    hide() {
      this.stopBack?.()
      this.isShown = false
      this.isList = false
      document.activeElement?.blur()
    },

    /** The controls go away some time after the last key */
    stay() {
      clearTimeout(this.hideTimer)
      this.hideTimer = setTimeout(() => {
        if (!this.isPaused && !this.panel && !this.isList && !this.isLoading) { this.hide() }
      }, HIDE_AFTER)
    },

    /** The next videos get this language too @param {string} language */
    setSpokenLanguage(language) {
      this.voiceFrom = language
      if (this.voiceTo !== language) { return }
      this.voiceInto = getOtherVoice(language)
      if (this.voiceMode === 'live' && this.voiceInto !== LIVE_VOICE) { this.voiceMode = 'yandex' }
    },
    setVoiceLanguage(language) {
      this.voiceInto = ''
      if (this.voiceFrom === language) { this.voiceFrom = '' }
      if (this.voiceMode === 'live' && language !== LIVE_VOICE) { this.voiceMode = 'yandex' }
      this.$store.dispatch('updateVoiceOverLanguage', language)
    },

    async closePanel() {
      if (['voiceFrom', 'voiceTo'].includes(this.panel)) {
        this.panel = 'voice'
        return
      }
      this.panel = ['quality', 'captions', 'audio', 'voice', 'speed'].includes(this.panel) && !this.isShort ? 'settings' : null
    },

    /** @param {KeyboardEvent} event */
    scrollDescription(event) {
      event.preventDefault()
      event.target.scrollBy({ top: event.key === 'ArrowDown' ? innerHeight / 3 : -innerHeight / 3, behavior: 'smooth' })
    },

    // #endregion

    // #region The video

    togglePlay() {
      const { player } = this.$refs
      if (!player?.hasLoaded) { return }
      if (player.isPaused()) { player.play() } else { player.pause() }
      this.readTime()
    },

    /** @param {number} seconds */
    seek(seconds) {
      const { player } = this.$refs
      if (!player?.hasLoaded || this.isLive) { return }

      this.show('.bar')
      this.target = Math.max(0, Math.min((this.target ?? player.getCurrentTime()) + seconds, this.time.duration - 1))
      this.time.position = this.target
      clearTimeout(this.seekTimer)
      this.seekTimer = setTimeout(() => {
        this.$refs.player?.setCurrentTime(this.target)
        this.target = null
      }, SEEK_PAUSE)
    },

    readTime() {
      const video = this.$refs.player?.hasLoaded && this.$refs.player.getVideo()
      if (!video) { return }

      this.isPaused = video.paused
      this.mark = qualityMark(video)
      this.time = {
        position: this.target ?? video.currentTime,
        duration: Number.isFinite(video.duration) ? video.duration : 0,
        buffered: video.buffered.length > 0 ? video.buffered.end(video.buffered.length - 1) : 0
      }
    },

    readTracks() {
      const player = this.$refs.player?.getPlayer()
      if (!player) { return }

      const variants = this.activeFormat === 'legacy' ? [] : player.getVariantTracks()
      const active = variants.find(track => track.active)
      this.tracks = {
        qualities: [...new Set(variants.map(({ width, height }) => qualityOf(width, height)))].sort((a, b) => b - a),
        quality: active ? qualityOf(active.width, active.height) : 0,
        isAuto: player.getConfiguration().abr.enabled,
        captions: player.getTextTracks(),
        audio: [...deduplicateAudioTracks(player.getAudioTracks()).values()]
      }
    },

    handleLoaded() {
      this.handleVideoLoaded()
      // The next video of a list came after the person had left the app
      if (document.documentElement.classList.contains('isHidden')) { this.$refs.player.pause() }
      this.stay()
    },

    async handleEnd() {
      this.handlePlayerEnded()
      if (this.isShort) { return }

      // After the last video of a playlist come other ones
      const ofPlaylist = this.$refs.watchVideoPlaylist?.getFollowing()
      const video = ofPlaylist ?? (this.$store.getters.getPlayNextVideo ? this.getNext() : null)
      if (!video) {
        this.showOthers()
        return
      }

      this.dropOffer()
      this.panel = null
      this.hide()
      this.stopOfferBack = closeWithBack(this.refuseOffer)
      const others = new Map([...this.endVideos, ...this.recommendedVideos].map(other => [other.videoId, other]))
      others.delete(video.videoId)
      this.offer = { video, isOfPlaylist: !!ofPlaylist, left: NEXT_AFTER, others: [...others.values()].slice(0, 2) }
      this.offerTimer = setInterval(this.countDown, 1000)
      await this.$nextTick()
      focusIn(this.$refs.upNext)
    },

    /** The videos to go on with */
    showOthers() { this.show(this.recommendedVideos.length > 0 ? '.next' : '.play') },

    refuseOffer() {
      this.dropOffer()
      this.showOthers()
    },

    countDown() {
      // Played again or moved back
      if (!this.$refs.player?.getVideo()?.ended) {
        this.dropOffer()
        return
      }
      if (document.documentElement.classList.contains('isHidden')) { return }
      if (--this.offer.left > 0) { return }

      // Back leads to the page where the person chose a video, also after a whole night
      const { video, isOfPlaylist } = this.offer
      this.$router.replace({ path: `/watch/${video.videoId}`, query: isOfPlaylist ? { playlistId: this.playlistId, playlistType: this.playlistType } : {} })
    },

    dropOffer() {
      clearInterval(this.offerTimer)
      this.stopOfferBack?.()
      this.offer = null
    },

    getNext() { return chooseNext(this.offeredVideo, this.recommendedVideos) },

    opened() {
      this.dropOffer()
      if (!this.isShort) { noteOpened(this.videoId) }
    },

    handleSkipToNext() {
      if (this.watchingPlaylist) {
        this.$refs.watchVideoPlaylist?.playNextVideo()
      } else {
        const video = this.getNext()
        if (video) { this.$router.push(`/watch/${video.videoId}`) }
      }
    },

    percent(seconds) { return `${this.time.duration ? Math.min(100, seconds / this.time.duration * 100) : 0}%` },
    formatTime: (seconds) => formatDurationAsTimestamp(Math.floor(seconds)),
    speedName(speed) { return speed === 1 ? this.t('App.TV.Normal speed') : `${speed}×` },

    // #endregion

    // #region The account

    async readLikeStatus() {
      if (!this.$store.getters.getSignedIn) { return }
      const { videoId } = this
      try {
        const status = await getLikeStatus(videoId, this.isShort)
        if (videoId === this.videoId) { this.likeStatus = status }
      } catch (error) {
        console.error(error)
      }
    },

    /** @param {'LIKE' | 'DISLIKE'} status */
    async rate(status) {
      if (!this.$store.getters.getSignedIn) {
        showToast(this.t('App.Sign in for page'))
        return
      }
      const { videoId } = this
      const from = this.likeStatus ?? 'INDIFFERENT'
      this.likeStatus = from === status ? 'INDIFFERENT' : status
      try {
        await setLikeStatus(videoId, this.likeStatus)
      } catch (error) {
        console.error(error)
        if (videoId === this.videoId) { this.likeStatus = from }
        showToast(this.t('App.Account error'))
      }
    },

    async openLists() {
      if (!this.$store.getters.getSignedIn) {
        showToast(this.t('App.Sign in for page'))
        return
      }
      const lists = await loadLists(this.videoId)
      if (!lists) { return }
      this.lists = lists
      this.panel = 'lists'
    },

    // #endregion

    // #region Shorts

    /** YouTube shows fewer of these, and the next short comes. @param {(videoId: string) => Promise<void>} tell */
    async leaveShort(tell) {
      this.panel = null
      try {
        await tell(this.videoId)
        showToast(this.t('App.Not interested taken'))
        await this.moveShort(1)
      } catch (error) {
        console.error(error)
        showToast(this.t('App.Account error'))
      }
    },

    /** @param {1 | -1} step */
    async moveShort(step) {
      if (this.isMoving) { return }
      this.isMoving = true
      try {
        const id = await findShort(this.videoId, step)
        if (id) {
          await this.$router.replace(`/shorts/${id}`)
        }
      } catch (error) {
        console.error(error)
        showToast(this.t('App.Shorts error'))
      }
      this.isMoving = false
    }

    // #endregion
  }
}
</script>

<style src="./watch.css" />
