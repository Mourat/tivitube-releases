<template>
  <div
    ref="root"
    class="castPlayer"
  >
    <img
      :src="isShort ? getShortPicture(videoId) : thumbnail"
      alt=""
      @load="isShort && replaceGreyPicture($event)"
    >
    <div class="castControls">
      <div class="castTop">
        <button
          v-if="!isShort"
          class="shrinkButton"
          type="button"
          :aria-label="$t('Close')"
          @click="shrink"
        />
        <p>{{ $t('App.Plays on TV', { tv: cast.tv }) }}{{ quality }}</p>
        <button
          type="button"
          :aria-label="$t('App.Cast')"
          @click="isCastOpen = true"
        >
          <FontAwesomeIcon :icon="['fas', 'yt-cast-connected']" />
        </button>
      </div>
      <div class="castButtons">
        <button
          v-if="watchingPlaylist"
          type="button"
          :aria-label="$t('App.Previous video')"
          @click="emit('skip-to-prev')"
        >
          <FontAwesomeIcon :icon="['fas', 'step-backward']" />
        </button>
        <button
          class="castPlay"
          :class="{ loading: cast.loading }"
          type="button"
          :aria-label="cast.playing ? $t('App.Pause') : $t('App.Play')"
          @click="togglePlayOnTv"
        >
          <FontAwesomeIcon
            :icon="['fas', cast.playing || cast.loading ? 'pause' : 'play']"
          />
        </button>
        <button
          v-if="!isShort"
          type="button"
          :aria-label="$t('App.Next video')"
          @click="emit('skip-to-next')"
        >
          <FontAwesomeIcon :icon="['fas', 'step-forward']" />
        </button>
      </div>
      <div class="castBottom">
        <span>{{ formatDurationAsTimestamp(Math.floor(shownPosition)) }} / {{ formatDurationAsTimestamp(Math.floor(cast.duration)) }}</span>
        <input
          class="castSeek"
          type="range"
          min="0"
          :max="Math.max(1, Math.floor(cast.duration))"
          :value="shownPosition"
          :style="{ '--done': `${cast.duration > 0 ? shownPosition / cast.duration * 100 : 0}%` }"
          :aria-label="$t('App.Position')"
          :disabled="!(cast.duration > 0)"
          @input="dragged = Number($event.target.value)"
          @change="seek"
        >
      </div>
    </div>
  </div>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'

import { getShortPicture, replaceGreyPicture } from '../renderer/helpers/api/shorts'
import { formatDurationAsTimestamp } from '../renderer/helpers/utils'
import { cast, disconnectTv, isCastOpen, playOnTv, seekOnTv, setEndedListener, setTvVolume, togglePlayOnTv } from './cast'
import { setRemote } from './media'

/** In the place of the player while a TV plays the video. It has the functions that the page of a video calls */
const props = defineProps({
  videoId: {
    type: String,
    required: true
  },
  startTime: {
    type: Number,
    default: null
  },
  thumbnail: {
    type: String,
    default: ''
  },
  watchingPlaylist: {
    type: Boolean,
    default: false
  },
  isShort: {
    type: Boolean,
    default: false
  }
})
const emit = defineEmits(['loaded', 'timeupdate', 'ended', 'skip-to-next', 'skip-to-prev'])

const root = useTemplateRef('root')
/** Where the finger is on the bar @type {import('vue').Ref<number | null>} */
const dragged = ref(null)
const shownPosition = computed(() => dragged.value ?? cast.position)

function seek(event) {
  seekOnTv(Number(event.target.value))
  dragged.value = null
}

const quality = computed(() => cast.quality > 0 ? ` · ${cast.quality >= 2160 ? '4K' : `${cast.quality}p`}` : '')

const shrink = () => window.dispatchEvent(new Event('shrink-video'))

// The TV has gone on to another video by itself, or somebody chose one there
watch(() => cast.video, (id) => {
  // Not an import: navigation.js needs the router, and the router loads this file
  if (id && id !== props.videoId && !props.isShort) { require('./navigation').changeVideo(`/watch/${id}`) }
})
watch(() => cast.position, (position) => emit('timeupdate', position))

const session = navigator.mediaSession
const actions = {
  play: () => { if (!cast.playing) { togglePlayOnTv() } },
  pause: () => { if (cast.playing) { togglePlayOnTv() } },
  seekto: ({ seekTime }) => seekOnTv(seekTime),
  volume: ({ seekTime }) => setTvVolume(Math.round(seekTime)),
  stopcast: disconnectTv
}

watch(() => [cast.playing, cast.volume, cast.duration, cast.position], () => {
  setRemote({ volume: cast.volume, relay: cast.relay })
  session.playbackState = cast.playing || cast.loading ? 'playing' : 'paused'
  session.setPositionState({ duration: cast.duration || undefined, position: cast.position })
}, { immediate: true })

onMounted(() => {
  Object.entries(actions).forEach(([name, action]) => session.setActionHandler(name, action))
  if (cast.video !== props.videoId) { playOnTv(props.videoId, props.startTime ?? 0) }
  setEndedListener(() => emit('ended'))
  emit('loaded')
  // The picture of a short gives way when its video has one (ShortsNavigation.vue)
  root.value.dispatchEvent(new Event('loadeddata'))
})
onBeforeUnmount(() => {
  setEndedListener(null)
  Object.keys(actions).forEach(name => session.setActionHandler(name, null))
  setRemote(null)
  session.playbackState = 'none'
})

defineExpose({
  hasLoaded: true,
  getVideo: () => undefined,
  isPaused: () => !cast.playing,
  play: actions.play,
  pause: actions.pause,
  getCurrentTime: () => cast.position,
  setCurrentTime: seekOnTv,
  exitFullscreen: () => {},
  destroyPlayer: async () => ({ startNextVideoInFullscreen: false, startNextVideoInFullwindow: false, startNextVideoInPip: false })
})
</script>
