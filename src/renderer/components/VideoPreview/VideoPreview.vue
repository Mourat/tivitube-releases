<template>
  <div
    v-if="source"
    v-show="isPlaying"
    class="preview"
  >
    <!-- `videoPreview`: tabs.js lets the other tabs play while this one is silent -->
    <video
      ref="video"
      class="videoPreview"
      :src="source.url"
      :muted="isMuted"
      autoplay
      loop
      playsinline
      disablepictureinpicture
      @playing="isPlaying = true"
      @error="source = null"
    />
    <button
      v-if="!silent"
      class="sound"
      type="button"
      :title="label"
      :aria-label="label"
      @click.stop.prevent="toggleSound"
    >
      <FontAwesomeIcon :icon="['fas', isMuted ? 'volume-mute' : 'volume-high']" />
    </button>
  </div>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'

import store from '../../store/index'
import { loadPreview, previewHasSound } from '../../helpers/video-preview'

const props = defineProps({
  videoId: {
    type: String,
    required: true
  },
  /** Beside a video that plays */
  silent: {
    type: Boolean,
    default: false
  }
})

const { t } = useI18n()

const video = useTemplateRef('video')
const source = shallowRef(null)
const isPlaying = ref(false)
const isMuted = computed(() => props.silent || !previewHasSound.value)
const label = computed(() => isMuted.value ? t('App.Turn on the sound') : t('App.Turn off the sound'))

let isClosed = false

onMounted(async () => {
  try {
    const preview = await loadPreview(props.videoId)
    if (!preview) { return }
    // Before the time of the advertising is over, YouTube does not give the file
    await new Promise(resolve => setTimeout(resolve, Math.max(preview.startAt - Date.now(), 0)))
    if (isClosed) { return }
    source.value = preview
    await nextTick()
    setVolume()
  } catch (error) {
    console.warn('No preview', error)
  }
})

// Else the video would go on loading
onBeforeUnmount(() => {
  isClosed = true
  if (video.value) {
    video.value.removeAttribute('src')
    video.value.load()
  }
})

function setVolume() {
  if (!video.value) { return }
  // Loud videos are lowered to the common level, as in the player
  video.value.volume = store.getters.getDefaultVolume * 10 ** (-Math.max(source.value.loudness, 0) / 20)
}

function toggleSound() {
  previewHasSound.value = !previewHasSound.value
  setVolume()
  // A new start with sound pauses the videos of the other tabs
  if (previewHasSound.value) {
    video.value.muted = false
    video.value.pause()
    video.value.play()
  }
}
</script>

<style scoped src="./VideoPreview.css" />
