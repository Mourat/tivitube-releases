<template>
  <div
    ref="container"
    class="ftVideoPlayer shaka-video-container"
  >
    <!-- eslint-disable-next-line vuejs-accessibility/media-has-caption -->
    <video
      ref="video"
      class="player"
      preload="auto"
      crossorigin="anonymous"
      playsinline
      autoplay
      :poster="thumbnail"
      @play="handlePlay"
      @pause="handlePause"
      @ended="handleEnded"
      @seeking="handleSeeking"
      @timeupdate="handleTimeupdate"
    />
    <!--
      VR playback is only possible for VR videos with "EQUIRECTANGULAR" projection
      This intentionally doesn't use the "useVrMode" computed prop,
      as that changes depending on the active format,
      but as we initialize the shaka-player UI once per watch page,
      the canvas has to exist even in audio-only mode, because the format may switch to DASH later.
    -->
    <canvas
      v-if="vrProjection === 'EQUIRECTANGULAR'"
      ref="vrCanvas"
      class="vrCanvas"
    />
    <div
      v-if="showOfflineMessage"
      class="offlineWrapper"
    >
      <p class="offlineMessage">
        <span>
          {{ t('Video.Player.You appear to be offline') }}
        </span>
        <br>
        <span class="offlineMessageSubtitle">
          {{ t('Video.Player.Playback will resume automatically when your connection comes back') }}
        </span>
      </p>
    </div>
    <div
      v-if="skippedSponsorBlockSegments.length > 0"
      class="skippedSegmentsWrapper"
    >
      <p
        v-for="{ uuid, translatedCategory } in skippedSponsorBlockSegments"
        :key="uuid"
        class="skippedSegment"
      >
        {{ t('Video.Player.Skipped segment', { segmentCategory: translatedCategory }) }}
      </p>
    </div>
  </div>
</template>

<script setup>
import shaka from 'shaka-player'
import { computed, onBeforeUnmount, onMounted, onUnmounted, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import store from '../../store/index.js'

import { adaptQuality, LITTLE, speedMeter } from '../../helpers/player/adapt-quality.js'
import { isConnectionLost, isNetworkThere, PATIENCE, secondsToRetry } from '../../helpers/player/connection-loss'
import { loudnessGain, releaseSound, setGain } from '../../helpers/player/sound.js'
import {
  deduplicateAudioTracks,
  findMostSimilarAudioBandwidth,
  getSponsorBlockSegments,
  logShakaError,
  manifestPreprocessorTXml,
  patchLiveHlsMainManifest,
  requestFilter,
  stopPowerSaveBlocker,
  translateSponsorBlockCategory
} from '../../helpers/player/utils.js'
import {
  showToast,
  throttle,
} from '../../helpers/utils.js'
import { MANIFEST_TYPE_SABR } from '../../helpers/player/SabrManifestParser.js'
import { rememberFormats } from '../../helpers/player/sabr-start'
import { setupSabrScheme } from '../../helpers/player/SabrSchemePlugin.js'
import { qualityOf } from '../../helpers/player/shown-quality.js'

/** Only plays: src/tv/WatchPage.vue has the controls */
const props = defineProps({
  format: {
    type: String,
    required: true
  },
  manifestSrc: {
    type: String,
    default: null
  },
  manifestMimeType: {
    type: String,
    required: true
  },
  sabrData: {
    type: Object,
    default: null
  },
  loudness: {
    type: Number,
    default: undefined
  },
  legacyFormats: {
    type: Array,
    default: () => ([])
  },
  startTime: {
    type: Number,
    default: null
  },
  captions: {
    type: Array,
    default: () => ([])
  },
  /** @type {import('vue').PropType<import('youtubei.js').Misc.Format[]>} */
  hlsAudioMetadata: {
    type: Array,
    default: () => ([])
  },
  videoId: {
    type: String,
    default: ''
  },
  thumbnail: {
    type: String,
    default: ''
  },
  vrProjection: {
    type: String,
    default: null
  },
  isShort: {
    type: Boolean,
    default: false
  },
  currentPlaybackRate: {
    type: Number,
    default: 1
  },
  delayLoadUntilUnix: {
    type: Number,
    default: 0
  },
})

const emit = defineEmits([
  'error',
  'loaded',
  'ended',
  'playback-rate-updated',
  'player-reload-requested',
])

/** @typedef {import('../../helpers/sponsorblock.js').SponsorBlockCategory} SponsorBlockCategory */

// The UTF-8 characters "h", "t", "t", and "p".
const HTTP_IN_HEX = 0x68747470

const RequestType = shaka.net.NetworkingEngine.RequestType
const AdvancedRequestType = shaka.net.NetworkingEngine.AdvancedRequestType
const { Severity: ErrorSeverity, Category: ErrorCategory, Code: ErrorCode } = shaka.util.Error

const { t } = useI18n()

/** @type {shaka.Player|null} */
let player = null

/** @type {shaka.ui.Overlay|null} */
let ui = null

const container = useTemplateRef('container')
const video = useTemplateRef('video')
const vrCanvas = useTemplateRef('vrCanvas')

const hasLoaded = ref(false)

const hasMultipleAudioTracks = ref(false)
const isLive = ref(false)

const activeLegacyFormat = shallowRef(null)

/** @type {number|null} */
let restoreCaptionIndex = null

// #region settings

/** @type {import('vue').ComputedRef<number | 'auto'>} */
const defaultQuality = computed(() => {
  const value = store.getters.getDefaultQuality

  // TODO: Revert when auto is fixed (720 is the default setttings value)
  if (value === 'auto') { return 720 }
  // if (value === 'auto') { return value }

  return parseInt(value)
})

const seekingIsPossible = computed(() => {
  if (props.manifestMimeType !== 'application/x-mpegurl') {
    return true
  }

  const match = props.manifestSrc.match(/\/(?:manifest|playlist)_duration\/(\d+)\//)

  // Post live DVR HLS manifests URLs contain /force_finished/1
  return props.manifestSrc.includes('/force_finished/1') ||
    // Check how many seconds we are allowed to seek, 30 is too short, 3600 is an hour which is great
    (match != null && parseInt(match[1] || '0') > 30)
})

/** @type {import('vue').ComputedRef<boolean>} */
const useSponsorBlock = computed(() => {
  return store.getters.getUseSponsorBlock
})

// #endregion settings

// #region SponsorBlock

/** The TV has one switch for all advertising @type {SponsorBlockCategory[]} */
const SKIPPED = ['sponsor', 'selfpromo']

/**
 * @type {{
 *   uuid: string
 *   category: SponsorBlockCategory
 *   startTime: number,
 *   endTime: number
 * }[]}
 */
let sponsorBlockSegments = []

/**
 * Yes a map would be much more suitable for this (unlike objects they retain the order that items were inserted),
 * but Vue 2 doesn't support reactivity on Maps, so we have to use an array instead
 * @type {import('vue').Ref<{uuid: string, translatedCategory: string, timeoutId: number}[]>}
 */
const skippedSponsorBlockSegments = ref([])

async function setupSponsorBlock() {
  let segments

  try {
    segments = await getSponsorBlockSegments(props.videoId, SKIPPED)
  } catch (e) {
    console.error(e)
    segments = []
  }

  // check if the component is already getting destroyed
  // which is possible because this function runs asynchronously
  if (!ui || !player) {
    return
  }

  sponsorBlockSegments = segments
}

/**
 * @param {number} currentTime
 */
function skipSponsorBlockSegments(currentTime) {
  const video_ = video.value

  let newTime = 0
  const skippedSegments = []

  sponsorBlockSegments.forEach(segment => {
    if (currentTime < segment.endTime &&
      (segment.startTime <= currentTime ||
        // if we already have a segment to skip, check if there are any that are less than 150ms later,
        // so that we can skip them all in one go (especially useful on slow connections)
        (newTime > 0 && (segment.startTime < newTime || segment.startTime - newTime <= 0.150) && segment.endTime > newTime))) {
      newTime = segment.endTime
      skippedSegments.push(segment)
    }
  })

  if (newTime === 0 || video_.ended) {
    return
  }

  const videoEnd = player.seekRange().end

  if (Math.abs(videoEnd - currentTime) < 1 || video_.ended) {
    return
  }

  if (newTime > videoEnd || Math.abs(videoEnd - newTime) < 1) {
    newTime = videoEnd
  }

  video_.currentTime = newTime

  skippedSegments.forEach(({ uuid, category }) => {
    // if the element already exists, just update the timeout, instead of creating a duplicate
    // can happen at the end of the video sometimes
    const existingSkip = skippedSponsorBlockSegments.value.find(skipped => skipped.uuid === uuid)
    if (existingSkip) {
      clearTimeout(existingSkip.timeoutId)

      existingSkip.timeoutId = setTimeout(() => {
        const index = skippedSponsorBlockSegments.value.findIndex(skipped => skipped.uuid === uuid)
        skippedSponsorBlockSegments.value.splice(index, 1)
      }, 2000)
    } else {
      skippedSponsorBlockSegments.value.push({
        uuid,
        translatedCategory: translateSponsorBlockCategory(category),
        timeoutId: setTimeout(() => {
          const index = skippedSponsorBlockSegments.value.findIndex(skipped => skipped.uuid === uuid)
          skippedSponsorBlockSegments.value.splice(index, 1)
        }, 2000)
      })
    }
  })
}

// #endregion SponsorBlock

// #region player config

/**
 * @param {'dash'|'audio'|'legacy'} format
 * @param {boolean} useAutoQuality
 * @returns {shaka.extern.PlayerConfiguration}
 */
function getPlayerConfig(format, useAutoQuality = false) {
  return {
    // YouTube uses these values and they seem to work well in FreeTube too,
    // so we might as well use them
    streaming: {
      // Many shorts are left after a few seconds. Loaded to the end, each would cost YouTube's server a dozen requests
      // for nothing, and many requests make it block the address
      bufferingGoal: props.isShort ? 20 : 180,
      rebufferingGoal: 0.02,
      bufferBehind: 300
    },
    manifest: {
      disableVideo: format === 'audio',

      // makes captions work for live streams and doesn't seem to have any negative affect on VOD videos
      segmentRelativeVttTiming: true,
      dash: {
        manifestPreprocessorTXml
      },
    },
    abr: {
      enabled: useAutoQuality,

      // This only affects the "auto" quality, users can still manually select whatever quality they want.
      restrictToElementSize: useAutoQuality,

      // The first piece of the video is asked for before `setDashQuality` can select anything.
      // In another quality it would be thrown away, and the video would start later
      ...useAutoQuality || format !== 'dash'
        ? {}
        : {
            useNetworkInformation: false,
            defaultBandwidthEstimate: 1e12,
            restrictions: { maxHeight: defaultQuality.value, maxWidth: Math.ceil(defaultQuality.value * 16 / 9) }
          }
    },

    // The sound of the author, not "Stable Volume" or a dubbed one
    preferredAudio: [{ role: 'main' }],

    // Prioritise variants that are predicted to play:
    // - `smooth`: without dropping frames
    // - `powerEfficient` the spec is quite vague but in Chromium it should prioritise hardware decoding when available
    // https://developer.mozilla.org/en-US/docs/Web/API/MediaCapabilities/decodingInfo
    preferredDecodingAttributes: format === 'dash' ? ['smooth', 'powerEfficient'] : [],

    // Electron doesn't like YouTube's vp9 VR video streams and throws:
    // "CHUNK_DEMUXER_ERROR_APPEND_FAILED: Projection element is incomplete; ProjectionPoseYaw required."
    // So use the AV1 and h264 codecs instead which it doesn't reject
    preferredVideo: typeof props.vrProjection === 'string' ? [{ codec: 'av01' }, { codec: 'avc1' }] : []
  }
}

// #endregion player config

// #region UI config

const useVrMode = computed(() => {
  return props.format === 'dash' && props.vrProjection === 'EQUIRECTANGULAR'
})

/** @type {shaka.extern.UIConfiguration} */
const uiConfig = {
  controlPanelElements: [],
  topControlPanelElements: [],
  bigButtons: [],
  addSeekBar: false,
  customContextMenu: false,
  doubleClickForFullscreen: false,
  seekOnTaps: false,
  singleClickForPlayAndPause: false,
  showUIAlways: props.isShort,
  showUIOnPaused: false,
  enableKeyboardPlaybackControls: false,
  mediaSession: {
    // Watch.js handles that
    handleMetadata: false,
    // Without the next and the previous video, which are for WatchVideoPlaylist
    supportedActions: ['pause', 'play', 'seekbackward', 'seekforward', 'seekto']
  }
}

watch(useVrMode, (displayInVrMode) => { ui?.configure({ displayInVrMode }) })

// #endregion UI config

// #region video event handlers

function handlePlay() {
  window.ftElectron.startPowerSaveBlocker()

  if ('mediaSession' in navigator) {
    navigator.mediaSession.playbackState = 'playing'
  }
}

function handlePause() {
  stopPowerSaveBlocker()

  if ('mediaSession' in navigator) {
    navigator.mediaSession.playbackState = 'paused'
  }
}

function handleEnded() {
  stopPowerSaveBlocker()

  if ('mediaSession' in navigator) {
    navigator.mediaSession.playbackState = 'none'
  }

  emit('ended')
}

function handleTimeupdate() {
  if (video.value) {
    const currentTime = video.value.currentTime

    if (useSponsorBlock.value && sponsorBlockSegments.length > 0 && canSeek()) {
      skipSponsorBlockSegments(currentTime)
    }
  }
}

const videoElementWidth = ref(0)
const videoElementHeight = ref(0)

/** @type {ResizeObserver} */
const videoResizeObserver = new ResizeObserver(() => {
  if (video.value) {
    const devicePixelRatio = window.devicePixelRatio > 1 ? window.devicePixelRatio : 1
    const video_ = video.value

    videoElementWidth.value = video_.clientWidth * devicePixelRatio
    videoElementHeight.value = video_.clientHeight * devicePixelRatio
  }
})

const playerWidth = computed(() => Math.round(videoElementWidth.value))
const playerHeight = computed(() => Math.round(videoElementHeight.value))

// #endregion video event handlers

// #region SABR

/** @type {shaka.extern.Manifest | undefined} */
let sabrManifest

/** @type {import('../../helpers/player/SabrSchemePlugin.js').SabrStream | undefined} */
let sabrStream
/** @type {AbortController | undefined} */
let sabrAbortController

if (props.sabrData) {
  sabrStream = /** @__NOINLINE__ */ setupSabrScheme(props.sabrData, () => player, () => sabrManifest, playerWidth, playerHeight)
  sabrAbortController = new AbortController()
  // Since there can be 2 requests at the same time (video + audio), we throttle the listener to only show the message once
  sabrStream.onBackoffRequested(throttle(({ backoffMs }) => {
    // Short waits are usual at the start of a video
    if (backoffMs < 3000) { return }

    showToast(
      ({ remainingMs }) => {
        // `+value` converts string back to float
        return t('Video.Watch.Remaining SABR backoff time: {remindingTimeSeconds}s', { remindingTimeSeconds: +(remainingMs / 1000).toFixed(1) })
      },
      // So that we don't see last countdown text like 0/N
      backoffMs,
      null,
      sabrAbortController.signal,
    )
  }, 1000))
  sabrStream.onReloadOnce(() => {
    sabrAbortController.abort()
    emit('player-reload-requested')
  })
}

// #endregion SABR

// #region request/response filters

/** @type {shaka.extern.ResponseFilter} */
async function responseFilter(type, response, context) {
  if (type === RequestType.SEGMENT) {
    const url = new URL(response.uri)

    if (url.protocol === 'sabr:') {
      return
    }

    if (response.data && response.data.byteLength > 4 &&
      new DataView(response.data).getUint32(0) === HTTP_IN_HEX) {
      // Interpret the response data as a URL string.
      const responseAsString = shaka.util.StringUtils.fromUTF8(response.data)

      const retryParameters = player.getConfiguration().streaming.retryParameters

      // Make another request for the redirect URL.
      const uris = [responseAsString]
      const redirectRequest = shaka.net.NetworkingEngine.makeRequest(uris, retryParameters)
      const requestOperation = player.getNetworkingEngine().request(type, redirectRequest, context)
      const redirectResponse = await requestOperation.promise

      // Modify the original response to contain the results of the redirect
      // response.
      response.data = redirectResponse.data
      response.headers = redirectResponse.headers
      response.uri = redirectResponse.uri
    } else {
      // Fix positioning for auto-generated subtitles
      if (url.hostname.endsWith('.youtube.com') && url.pathname === '/api/timedtext' &&
        url.searchParams.get('caps') === 'asr' && url.searchParams.get('kind') === 'asr' && url.searchParams.get('fmt') === 'vtt') {
        const stringBody = new TextDecoder().decode(response.data)
        // position:0% for LTR text and position:100% for RTL text
        const cleaned = stringBody.replaceAll(/ align:start position:(?:10)?0%$/gm, '')

        response.data = new TextEncoder().encode(cleaned).buffer
      }
    }
  } else if (type === RequestType.MANIFEST && context.type === AdvancedRequestType.MASTER_PLAYLIST) {
    const result = patchLiveHlsMainManifest(response.data, props.hlsAudioMetadata)

    if (result !== response.data) {
      response.data = result
    }
  } else if (type === RequestType.MANIFEST && context.type === AdvancedRequestType.MEDIA_PLAYLIST) {
    const url = new URL(response.uri)

    let modifiedText

    // The audio-only streams are actually raw AAC, so correct the file extension from `.ts` to `.aac`
    if (/\/itag\/23[34]\//.test(url.pathname) || url.searchParams.get('itag') === '233' || url.searchParams.get('itag') === '234') {
      modifiedText = new TextDecoder().decode(response.data).replaceAll('/file/seg.ts', '/file/seg.aac')
    }

    if (modifiedText) {
      response.data = new TextEncoder().encode(modifiedText).buffer
    }
  }
}

// #endregion request/response filters

// #region set quality

/**
 * @param {number} quality
 * @param {number | undefined} audioBandwidth
 * @param {string | undefined} label
 * @param {boolean} isNow drops what is loaded already, or it plays to its end in the old quality, up to 3 minutes
 */
function setDashQuality(quality, audioBandwidth, label, isNow = false) {
  let variants = player.getVariantTracks()

  if (label) {
    variants = variants.filter(variant => variant.label === label)
  } else if (hasMultipleAudioTracks.value) {
    // default audio track
    const filteredVariants = variants.filter(variant => variant.audioRoles.includes('main'))
    // Sometimes there is nothing marked as main, don't filter in this case
    if (filteredVariants.length > 0) {
      variants = filteredVariants
    }
  }

  const isPortrait = variants[0].height > variants[0].width

  let matches = variants.filter(variant => {
    const { width, height } = variant
    const [primary, secondary] = isPortrait ? [width, height] : [height, width]
    const aspectRatio = secondary / primary
    const resolution = aspectRatio > 16 / 9 ? Math.round(secondary * 9 / 16) : primary
    return quality === resolution
  })

  if (matches.length === 0) {
    matches = variants.filter(variant => {
      return quality > (isPortrait ? variant.width : variant.height)
    })
  }

  matches.sort((a, b) => isPortrait ? b.width - a.width : b.height - a.height)

  let chosenVariant

  if (typeof audioBandwidth === 'number') {
    const width = matches[0].width
    const height = matches[0].height

    matches = matches.filter(variant => variant.width === width && variant.height === height)

    chosenVariant = findMostSimilarAudioBandwidth(matches, audioBandwidth)
  } else {
    // The one that plays already can differ from the first one only in the sound
    chosenVariant = matches.find(({ active, height }) => active && height === matches[0].height) ?? matches[0]
  }

  // The seconds that stay hide the change
  player.selectVariantTrack(chosenVariant, isNow, isNow ? 5 : 0)
}

/**
 * @param {number|null} playbackPosition
 * @param {number|undefined} previousQuality
 */
async function setLegacyQuality(playbackPosition = null, previousQuality = undefined) {
  if (typeof previousQuality === 'undefined') {
    if (defaultQuality.value === 'auto') {
      previousQuality = Infinity
    } else {
      previousQuality = defaultQuality.value
    }
  }

  /** @type {object[]} */
  const legacyFormats = props.legacyFormats
  if (legacyFormats.length === 0) { return }

  const isPortrait = legacyFormats[0].height > legacyFormats[0].width

  let matches = legacyFormats.filter(variant => {
    return previousQuality === isPortrait ? variant.width : variant.height
  })

  if (matches.length === 0) {
    matches = legacyFormats.filter(variant => {
      return previousQuality > isPortrait ? variant.width : variant.height
    })

    if (matches.length > 0) {
      matches.sort((a, b) => b.bitrate - a.bitrate)
    } else {
      matches = legacyFormats.sort((a, b) => a.bitrate - b.bitrate)
    }
  }

  hasMultipleAudioTracks.value = false

  const [format] = matches
  activeLegacyFormat.value = format
  try {
    await player.load(format.url, playbackPosition, format.mimeType)
  } catch (error) {
    handleError(error, 'setLegacyQuality', format)
  }
}

/** What the user has chosen and what the connection carries instead, while that is less */
let lowered = null
let qualityChangedAt = 0
let qualityRaisedAt = 0
let failedRaises = 0

function handleSeeking() {
  qualityChangedAt = Date.now()
}

/** Lowers the quality on a slow connection instead of stopping, and brings it back later */
function followConnection() {
  if (!player || !hasLoaded.value || props.format !== 'dash' || isLive.value) { return }

  const { buffered, currentTime, duration, paused, readyState } = video.value
  const tracks = player.getVariantTracks()
  const active = tracks.find(track => track.active)
  if (!active) { return }

  /** @type {Map<number, shaka.extern.Track>} */
  const byQuality = new Map()
  for (const track of tracks.filter(({ audioId, hdr }) => audioId === active.audioId && hdr === active.hdr).sort((a, b) => a.bandwidth - b.bandwidth)) {
    byQuality.set(qualityOf(track.width, track.height), track)
  }

  const current = qualityOf(active.width, active.height)
  // Another quality than the one set here is a choice in the menu
  if (lowered?.to !== current) { lowered = null }

  let ahead = 0
  for (let i = 0; i < buffered.length; i++) {
    if (buffered.start(i) <= currentTime + 0.1 && buffered.end(i) > currentTime) { ahead = buffered.end(i) - currentTime }
  }
  // Before the first picture the video counts as paused too
  if (paused && ahead < LITTLE && readyState > HTMLMediaElement.HAVE_CURRENT_DATA) { return }

  const wanted = lowered?.from ?? current
  const now = Date.now()
  const quality = adaptQuality({
    levels: [...byQuality].map(([quality, { bandwidth }]) => ({ quality, bandwidth })).sort((a, b) => a.quality - b.quality),
    current,
    wanted,
    speed: speedMeter.speed(),
    ahead,
    left: duration - currentTime,
    since: (now - qualityChangedAt) / 1000,
    failed: failedRaises
  })
  if (quality === null) { return }

  const isRaised = quality > current
  if (isRaised) {
    qualityRaisedAt = now
  } else {
    failedRaises = now - qualityRaisedAt < 60_000 ? failedRaises + 1 : 0
    if (!lowered) { showToast(t('App.Slow connection', { quality }), 5000) }
  }

  lowered = quality < wanted ? { from: wanted, to: quality } : null
  qualityChangedAt = now
  // Without the clearing up to 3 minutes would still come in the old quality
  player.selectVariantTrack(byQuality.get(quality), true, isRaised ? 15 : LITTLE)
}

const followTimer = setInterval(followConnection, 1000)

// #endregion set quality

function canSeek() {
  if (!player || !hasLoaded.value) {
    return false
  }

  const seekRange = player.seekRange()

  // Seeking not possible e.g. with live HLS
  if (seekRange.start === seekRange.end || !seekingIsPossible.value) {
    return false
  }

  return true
}

/** Pieces of the video that failed since the last one that was loaded */
let failedTries = 0
let failingSince = 0

/**
 * @param {shaka.util.Error} error
 * @returns {boolean} whether the player tries again by itself
 */
function waitForConnection(error) {
  // The patience ends only a while after the loaded part has run out
  if (failedTries === 0 || !player.isBuffering()) { failingSince = Date.now() }

  const failingFor = Date.now() - failingSince
  if (failingFor > PATIENCE && isConnectionLost(error)) {
    // With no network at all a new session cannot help. Else the server of the video is the one that is gone
    isNetworkThere().then((isThere) => {
      if (!player) { return }
      if (isThere) { handleError(error, 'the server of the video is gone'); return }
      failingSince = Date.now()
      player.retryStreaming()
    })
    return true
  }

  const seconds = secondsToRetry(error, failedTries, failingFor)
  if (seconds === null || !player.retryStreaming(seconds)) { return false }

  failedTries++
  console.warn(`The connection is lost, next try in ${seconds} s`, error.data)
  return true
}

let ignoreErrors = false

/**
 * @param {shaka.util.Error} error
 * @param {string} context
 * @param {object?} details
 */
function handleError(error, context, details) {
  // These two errors are just wrappers around another error, so use the original error instead
  // As they can be nested (e.g. multiple googlevideo redirects because the server was far away from the user) we should pick the inner most one
  while (error.code === ErrorCode.REQUEST_FILTER_ERROR || error.code === ErrorCode.RESPONSE_FILTER_ERROR) {
    error = error.data[0]
  }

  // Allow shaka-player to retry on potentially recoverable network errors
  if (error.severity === ErrorSeverity.RECOVERABLE && error.category === ErrorCategory.NETWORK) {
    /** @type {keyof ErrorCategory} */
    const categoryText = Object.keys(ErrorCategory).find((/** @type {keyof ErrorCategory} */ key) => ErrorCategory[key] === error.category)

    /** @type {keyof ErrorCode} */
    const codeText = Object.keys(ErrorCode).find((/** @type {keyof ErrorCode} */ key) => ErrorCode[key] === error.code)

    console.warn(
      'Recoverable network error retrying...\n' +
      `Category: ${categoryText} (${error.category})\n` +
      `Code: ${codeText} (${error.code})\n` +
      'Data', error.data
    )
    return
  }

  if (context === 'shaka error handler' && waitForConnection(error)) { return }

  logShakaError(error, context, props.videoId, details)

  // text related errors aren't serious (captions and seek bar thumbnails), so we should just log them
  // TODO: consider only emitting when the severity is crititcal?
  if (
    !ignoreErrors &&
    error.category !== shaka.util.Error.Category.TEXT &&
    !(error.code === shaka.util.Error.Code.BAD_HTTP_STATUS && error.data[0].startsWith('https://www.youtube.com/api/timedtext'))
  ) {
    // don't react to multiple consecutive errors, otherwise we don't give the format fallback from the previous error a chance to work
    ignoreErrors = true

    emit('error', error)

    stopPowerSaveBlocker()

    if ('mediaSession' in navigator) {
      navigator.mediaSession.playbackState = 'none'
    }
  }
}

// #region offline message

const isOffline = ref(!navigator.onLine)
const isBuffering = ref(false)

function onlineHandler() {
  isOffline.value = false
}

function offlineHandler() {
  isOffline.value = true
}

window.addEventListener('online', onlineHandler)
window.addEventListener('offline', offlineHandler)

// Only display the offline message while buffering/the loading symbol is visible.
// If we briefly lose the connection but it comes back before the buffer is empty,
// the user won't notice anything so we don't need to display the message.
const showOfflineMessage = computed(() => {
  return isOffline.value && isBuffering.value
})

// #endregion offline message

// #region setup
const initLoadWaitTimeToastAC = new AbortController()

onMounted(async () => {
  const videoElement = video.value
  setGain(videoElement, 'loudness', loudnessGain(props.loudness))

  const localPlayer = new shaka.Player()

  ui = new shaka.ui.Overlay(
    localPlayer,
    container.value,
    videoElement,
    vrCanvas.value
  )

  // This has to be called after creating the UI, so that the player uses the UI's UITextDisplayer
  // otherwise it uses the browsers native captions which get displayed underneath the UI controls
  await localPlayer.attach(videoElement)

  videoElement.playbackRate = props.currentPlaybackRate

  // check if the component is already getting destroyed
  // which is possible because this function runs asynchronously
  if (!ui) {
    return
  }

  const controls = ui.getControls()
  player = controls.getPlayer()

  player.addEventListener('buffering', event => {
    isBuffering.value = event.buffering
  })

  player.addEventListener('error', event => handleError(event.detail, 'shaka error handler'))
  player.addEventListener('segmentappended', () => { failedTries = 0 })

  player.configure(getPlayerConfig(props.format, defaultQuality.value === 'auto'))

  player.getNetworkingEngine().registerRequestFilter(requestFilter)
  player.getNetworkingEngine().registerResponseFilter(responseFilter)

  videoResizeObserver.observe(videoElement)

  ui.configure({ ...uiConfig, displayInVrMode: useVrMode.value })

  player.addEventListener('loading', () => {
    hasLoaded.value = false
  })

  player.addEventListener('loaded', handleLoaded)

  if (useSponsorBlock.value) {
    setupSponsorBlock()
  }

  window.addEventListener('beforeunload', stopPowerSaveBlocker)

  await performFirstLoad()
  // Whatever runs after `performFirstLoad` might be after switching to another page due to SABR backoff

  player?.addEventListener('ratechange', () => {
    emit('playback-rate-updated', player.getPlaybackRate())
  })
})
onUnmounted(() => {
  initLoadWaitTimeToastAC.abort()
})

async function performFirstLoad() {
  if (sabrStream) {
    // Longer timeout for receiving larger responses
    player.configure({
      streaming: {
        retryParameters: {
          timeout: 30 * 1000 * 2,
        }
      }
    })
  } else {
    // Reset to default value
    player.configure({
      streaming: {
        retryParameters: {
          timeout: 30 * 1000,
        }
      }
    })
  }

  const initialLoadDelayMs = props.delayLoadUntilUnix - Date.now()
  if (initialLoadDelayMs > 0 && (props.format === 'legacy' || props.manifestMimeType !== MANIFEST_TYPE_SABR)) {
    showToast(
      ({ remainingMs }) => {
        // `+value` converts string back to float
        return t('Video.Watch.Remaining preroll-ad time: {remindingTimeSeconds}s', { remindingTimeSeconds: +(remainingMs / 1000).toFixed(1) })
      },
      // So that we don't see last countdown text like 0/N
      initialLoadDelayMs,
      null,
      initLoadWaitTimeToastAC.signal,
    )
    await new Promise((resolve) => setTimeout(resolve, initialLoadDelayMs))
  }

  if (props.format === 'dash' || props.format === 'audio') {
    try {
      await player.load(props.manifestSrc, props.startTime, props.manifestMimeType)

      if (defaultQuality.value !== 'auto') {
        if (props.format === 'dash') {
          setDashQuality(defaultQuality.value)
        } else {
          let variants = player.getVariantTracks()

          if (hasMultipleAudioTracks.value) {
            // default audio track
            variants = variants.filter(variant => variant.audioRoles.includes('main'))
          }

          const highestBandwidth = Math.max(...variants.map(variant => variant.audioBandwidth))
          variants = variants.filter(variant => variant.audioBandwidth === highestBandwidth)

          player.selectVariantTrack(variants[0])
        }
      }
    } catch (error) {
      handleError(error, 'loading dash/audio manifest and setting default quality in mounted')
    }
  } else {
    await setLegacyQuality(props.startTime)
  }
}

/**
 * Adds the captions and thumbnail tracks, also restores the previously selected captions track,
 * if this was triggered by a format change and the user had the captions enabled.
 */
async function handleLoaded() {
  hasLoaded.value = true
  qualityChangedAt = Date.now()
  // The limits of the start would hold back the "auto" quality later
  player.configure({ abr: { restrictToElementSize: true, restrictions: { maxHeight: Infinity, maxWidth: Infinity } } })
  emit('loaded')

  // ideally we would set this in the `streaming` event handler, but for HLS this is only set to true after the loaded event fires.
  isLive.value = player.isLive()
  // getAudioTracks() returns an empty array when no variant is active, so we can't do this in the `streaming` event
  hasMultipleAudioTracks.value = deduplicateAudioTracks(player.getAudioTracks()).size > 1

  if (props.format !== 'legacy' && props.manifestMimeType === MANIFEST_TYPE_SABR) {
    sabrManifest = player.getManifest()
    if (props.format === 'dash') { rememberFormats(player.getVariantTracks().find(track => track.active)) }
  }

  // For SABR we include the subtitles in the manifest
  if (props.format === 'legacy' || props.manifestMimeType !== MANIFEST_TYPE_SABR) {
    const promises = []

    for (const caption of props.captions) {
      if (props.format === 'legacy') {
        const url = new URL(caption.url)

        if (url.hostname.endsWith('.youtube.com') && url.pathname === '/api/timedtext' &&
          url.searchParams.get('caps') === 'asr' && url.searchParams.get('kind') === 'asr' && url.searchParams.get('fmt') === 'vtt') {
          promises.push((async () => {
            try {
              const response = await fetch(caption.url)
              let text = await response.text()

              // position:0% for LTR text and position:100% for RTL text
              text = text.replaceAll(/ align:start position:(?:10)?0%$/gm, '')

              const url = `data:${caption.mimeType};charset=utf-8,${encodeURIComponent(text)}`

              await player.addTextTrackAsync(
                url,
                caption.language,
                'captions',
                caption.mimeType,
                undefined, // codec, only needed if the captions are inside a container (e.g. mp4)
                caption.label
              )
            } catch (error) {
              if (error instanceof shaka.util.Error) {
                handleError(error, 'addTextTrackAsync', caption)
              } else {
                console.error(error)
              }
            }
          })())
        } else {
          promises.push(
            player.addTextTrackAsync(
              caption.url,
              caption.language,
              'captions',
              caption.mimeType,
              undefined, // codec, only needed if the captions are inside a container (e.g. mp4)
              caption.label
            )
              .catch(error => handleError(error, 'addTextTrackAsync', caption))
          )
        }
      } else {
        promises.push(
          player.addTextTrackAsync(
            caption.url,
            caption.language,
            'captions',
            caption.mimeType,
            undefined, // codec, only needed if the captions are inside a container (e.g. mp4)
            caption.label
          )
            .catch(error => handleError(error, 'addTextTrackAsync', caption))
        )
      }
    }

    await Promise.all(promises)
  }

  if (restoreCaptionIndex !== null) {
    const index = restoreCaptionIndex
    restoreCaptionIndex = null

    const textTrack = player.getTextTracks()[index]

    if (textTrack) {
      player.selectTextTrack(textTrack)
    }
  }
}

watch(
  () => props.format,
  /**
   * Handles changing between formats. It tries its best to backup and restore the settings:
   * - playback position
   * - paused state
   * - audio track
   * - captions track
   * - video quality
   * @param {'dash'|'audio'|'legacy'} newFormat
   * @param {'dash'|'audio'|'legacy'} oldFormat
   */
  async (newFormat, oldFormat) => {
    ignoreErrors = true

    // format switch happened before the player loaded, probably because of an error
    // as there are no previous player settings to restore, we should treat it like this was the original format
    if (!hasLoaded.value) {
      try {
        await player.unload()
      } catch { }

      ignoreErrors = false

      player.configure(getPlayerConfig(newFormat, defaultQuality.value === 'auto'))

      await performFirstLoad()
      return
    }

    const video_ = video.value

    const wasPaused = video_.paused

    let useAutoQuality = oldFormat === 'legacy' ? defaultQuality.value === 'auto' : player.getConfiguration().abr.enabled

    if (!wasPaused) {
      video_.pause()
    }

    const playbackPosition = video_.currentTime

    const activeCaptionIndex = player.getTextTracks().findIndex(caption => caption.active)

    if (activeCaptionIndex >= 0) {
      restoreCaptionIndex = activeCaptionIndex

      // hide captions before switching as shaka/the browser doesn't clean up the displayed captions
      // when switching away from the legacy formats
      player.selectTextTrack(null)
    } else {
      restoreCaptionIndex = null
    }

    if (newFormat === 'audio' || newFormat === 'dash') {
      let label
      let audioBandwidth
      let dimension

      if (oldFormat === 'legacy' && newFormat === 'dash') {
        const legacyFormat = activeLegacyFormat.value

        if (!useAutoQuality) {
          dimension = legacyFormat.height > legacyFormat.width ? legacyFormat.width : legacyFormat.height
        }
      } else if (oldFormat !== 'legacy') {
        const track = player.getVariantTracks().find(track => track.active)

        if (typeof track.audioBandwidth === 'number') {
          audioBandwidth = track.audioBandwidth
        }

        if (track.label) {
          label = track.label
        }
      }

      if (oldFormat === 'audio' && newFormat === 'dash' && !useAutoQuality) {
        if (defaultQuality.value !== 'auto') {
          dimension = defaultQuality.value
        } else {
          // Use auto as we don't know what resolution to pick
          useAutoQuality = true
        }
      }

      try {
        await player.unload()
      } catch { }

      ignoreErrors = false

      player.configure(getPlayerConfig(newFormat, useAutoQuality))

      try {
        await player.load(props.manifestSrc, playbackPosition, props.manifestMimeType)

        if (useAutoQuality) {
          if (label) {
            const audioTracks = deduplicateAudioTracks(player.getAudioTracks()).values()

            for (const track of audioTracks) {
              if (label === track.label) {
                player.selectAudioTrack(track)
                break
              }
            }
          }
        } else {
          if (dimension) {
            setDashQuality(dimension, audioBandwidth, label)
          } else {
            let variants = player.getVariantTracks()

            if (label) {
              variants = variants.filter(variant => variant.label === label)
            } else if (variants.length > 1) {
              // default audio track
              const filteredVariants = variants.filter(variant => variant.audioRoles.includes('main'))
              // Sometimes there is nothing marked as main, don't filter in this case
              if (filteredVariants.length > 0) {
                variants = filteredVariants
              }
            }

            let chosenVariant

            if (typeof audioBandwidth === 'number') {
              chosenVariant = findMostSimilarAudioBandwidth(variants, audioBandwidth)
            } else {
              chosenVariant = variants.reduce((previous, current) => {
                return previous === null || current.bandwidth > previous.bandwidth ? current : previous
              }, null)
            }

            player.selectVariantTrack(chosenVariant)
          }
        }
      } catch (error) {
        handleError(error, 'loading dash/audio manifest for format switch', `${oldFormat} -> ${newFormat}`)
      }
      activeLegacyFormat.value = null
    } else {
      let previousQuality

      if (oldFormat === 'dash') {
        const previousTrack = player.getVariantTracks().find(track => track.active)

        previousQuality = previousTrack.height > previousTrack.width ? previousTrack.width : previousTrack.height
      }

      try {
        await player.unload()
      } catch { }

      ignoreErrors = false

      await setLegacyQuality(playbackPosition, previousQuality)
    }

    if (wasPaused) {
      video_.pause()
    }
  }
)

// #endregion setup

// #region tear down

onBeforeUnmount(() => {
  hasLoaded.value = false
  clearInterval(followTimer)
  releaseSound(video.value)

  if (videoResizeObserver) {
    videoResizeObserver.disconnect()
  }

  stopPowerSaveBlocker()
  window.removeEventListener('beforeunload', stopPowerSaveBlocker)

  if ('mediaSession' in navigator) {
    navigator.mediaSession.playbackState = 'none'
  }

  skippedSponsorBlockSegments.value.forEach(segment => clearTimeout(segment.timeoutId))

  window.removeEventListener('online', onlineHandler)
  window.removeEventListener('offline', offlineHandler)
})

// #endregion tear down

// #region functions used by the watch page

/**
 * Vue's lifecycle hooks are synchonous, so if we destroy the player in {@linkcode onBeforeUnmount},
 * it won't be finished in time, as the player destruction is asynchronous.
 * To workaround that we destroy the player first and wait for it to finish before we unmount this component.
 */
async function destroyPlayer() {
  ignoreErrors = true

  if (ui) {
    // destroying the ui also destroys the player
    await ui.destroy()
    ui = null
    player = null
  } else if (player) {
    await player.destroy()
    player = null
  }

  if (sabrStream) {
    sabrStream.cleanup()
    sabrAbortController?.abort()
  }

  // shaka-player doesn't clear these itself, which prevents shaka.ui.Overlay from being garbage collected
  // Should really be fixed in shaka-player but it's easier just to do it ourselves
  if (container.value) {
    container.value.ui = null
  }

  if (video.value) {
    video.value.ui = null
  }
}

defineExpose({
  hasLoaded,

  getVideo: () => video.value,
  isPaused: () => video.value.paused,
  pause: () => video.value.pause(),
  play: () => video.value.play(),
  getCurrentTime: () => video.value.currentTime,
  /**
   * @param {number} time
   */
  setCurrentTime: (time) => {
    video.value.currentTime = time
  },
  destroyPlayer,

  getPlayer: () => player,
  /** @param {number} quality as qualityOf() counts it, 0: YouTube's choice for the speed of the connection */
  setQuality: (quality) => {
    player.configure({ abr: { enabled: quality === 0 } })
    if (quality > 0) { setDashQuality(quality, undefined, player.getVariantTracks().find(track => track.active)?.label, true) }
  },
  getSponsorSegments: () => sponsorBlockSegments
})

// #endregion functions used by the watch page

</script>

<style src="shaka-player/dist/controls.css" />
<style scoped src="./FtShakaVideoPlayer.css" />
