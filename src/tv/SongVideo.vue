<template>
  <video
    ref="video"
    class="songVideo"
    :class="{ isShown: clip.isShown }"
    muted
    playsinline
    disablepictureinpicture
  />
</template>

<script setup>
import { onBeforeUnmount, onMounted, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { getPosition } from '../android/music/sound'
import { noteFailure } from '../renderer/helpers/player/connection-loss'
import { showToast } from '../renderer/helpers/utils'
import { clip, failClip, isClipGoing } from '../android/music/clip'
import { followSound } from './song-video'

const { id } = defineProps({
  id: {
    type: String,
    required: true
  }
})

const { t } = useI18n()
const video = useTemplateRef('video')
const closing = new AbortController()

function show() {
  clip.isShown = true
  watch(isClipGoing, (isGoing) => {
    if (isGoing) { video.value?.play().catch(() => {}) } else { video.value?.pause() }
  }, { immediate: true })
}

onMounted(async () => {
  try {
    await followSound(video.value, id, closing.signal, show).catch((error) => {
      // A decoder can fail at one place of a video, each time. The same picture in the other kind of file has no such place
      if (closing.signal.aborted || video.value.error?.code !== MediaError.MEDIA_ERR_DECODE) { throw error }
      noteFailure({ video: id, time: Math.round(getPosition()), reason: video.value.error.message, then: 'other kind of file' })
      return followSound(video.value, id, closing.signal, () => {
        if (!clip.isShown) { show() } else if (isClipGoing.value) { video.value.play().catch(() => {}) }
      }, 'video/mp4')
    })
  } catch (error) {
    if (closing.signal.aborted) { return }
    console.warn('No video', id, error)
    noteFailure({ video: id, time: Math.round(getPosition()), code: error.code, reason: error.message, then: 'cover' })
    failClip()
    showToast(t('App.Clip does not load'))
  }
})

onBeforeUnmount(() => {
  closing.abort()
  clip.isShown = false
})
</script>

<style scoped>
.songVideo {
  block-size: 100%;
  inline-size: 100%;
  inset: 0;
  object-fit: contain;
  opacity: 0;
  position: absolute;
  transition: opacity 0.8s;
}

.songVideo.isShown {
  opacity: 1;
}
</style>
