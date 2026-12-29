<template>
  <div
    class="shortsControls"
    data-row
  >
    <button
      ref="video"
      class="video"
      type="button"
      :aria-label="isPaused ? t('App.Play') : t('App.Pause')"
      @click="emit('toggle')"
      @keydown.up="move($event, -1)"
      @keydown.down="move($event, 1)"
    >
      <FontAwesomeIcon
        v-if="isPaused"
        :icon="['fas', 'play']"
      />
      <span
        class="progress"
        :style="{ inlineSize: `${progress * 100}%` }"
      />
    </button>
    <div class="words">
      <h1 dir="auto">
        {{ title }}
      </h1>
      <p dir="auto">
        <img
          v-if="channel.thumbnail"
          :src="channel.thumbnail"
          alt=""
        >
        {{ channel.name }}
      </p>
      <p class="facts">
        {{ facts.map(({ value, label }) => `${value} ${label}`).join(' • ') }}
      </p>
    </div>
    <div
      class="actions"
      data-column
    >
      <button
        v-for="{ icon, label, act } in actions"
        :key="label"
        class="listButton"
        type="button"
        @click="act"
      >
        <FontAwesomeIcon :icon="['fas', icon]" />
        {{ label }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { computed, onMounted, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import { blockChannel, canBlockChannel, markNotInterested } from '../renderer/helpers/api/account'
import { showToast } from '../renderer/helpers/utils'

const props = defineProps({
  videoId: { type: String, required: true },
  title: { type: String, required: true },
  channel: { type: Object, required: true },
  facts: { type: Array, required: true },
  isPaused: { type: Boolean, required: true },
  /** From 0 to 1 */
  progress: { type: Number, required: true },
  likeStatus: { type: String, default: null }
})

const emit = defineEmits(['toggle', 'move', 'rate'])

const { t } = useI18n()
const router = useRouter()
const video = useTemplateRef('video')

onMounted(() => video.value.focus({ preventScroll: true }))

const actions = computed(() => [
  { icon: props.likeStatus === 'LIKE' ? 'yt-thumb-up-filled' : 'yt-thumb-up', label: t('App.Like'), act: () => emit('rate', 'LIKE') },
  { icon: props.likeStatus === 'DISLIKE' ? 'yt-thumb-down-filled' : 'yt-thumb-down', label: t('App.Dislike'), act: () => emit('rate', 'DISLIKE') },
  { icon: 'yt-person-circle', label: t('App.TV.To channel'), act: () => router.push(`/channel/${props.channel.id}`) },
  { icon: 'yt-not-interested', label: t('App.Not interested'), act: () => leave(markNotInterested) },
  canBlockChannel(props.videoId) && { icon: 'circle-xmark', label: t('App.Do not recommend channel'), act: () => leave(blockChannel) }
].filter(Boolean))

/** @param {KeyboardEvent} event @param {1 | -1} step */
function move(event, step) {
  event.preventDefault()
  emit('move', step)
}

/** YouTube shows fewer of these, and the next short comes. @param {(videoId: string) => Promise<void>} tell */
async function leave(tell) {
  try {
    await tell(props.videoId)
    showToast(t('App.Not interested taken'))
    video.value.focus({ preventScroll: true })
    emit('move', 1)
  } catch (error) {
    console.error(error)
    showToast(t('App.Account error'))
  }
}
</script>

<style scoped>
.shortsControls {
  inset: 0;
  position: absolute;
}

.video {
  align-items: center;
  block-size: 100.8rem;
  border-radius: 3rem;
  display: flex;
  inline-size: 56.7rem;
  inset: 3.6rem auto auto 67.6rem;
  justify-content: center;
  overflow: hidden;
  position: absolute;
}

.video svg {
  background: rgb(0 0 0 / 60%);
  block-size: 6rem;
  border-radius: 50%;
  inline-size: 6rem;
  padding: 3rem;
}

.progress {
  background: #f03;
  block-size: 0.6rem;
  inset: auto auto 0 0;
  position: absolute;
}

.words {
  inline-size: 52rem;
  inset: auto auto 45rem 130rem;
  position: absolute;
}

.words h1 {
  -webkit-line-clamp: 4;
}

.words p {
  align-items: center;
  display: flex;
  font: 500 2.8rem/3.8rem Roboto, sans-serif;
  gap: 1.8rem;
  margin: 1.8rem 0 0;
}

.words .facts {
  color: #aaa;
  font: 400 2.4rem/3.4rem Roboto, sans-serif;
}

.words img {
  block-size: 6rem;
  border-radius: 50%;
  inline-size: 6rem;
}

.actions {
  inline-size: 56rem;
  inset: auto auto 3.6rem 128rem;
  position: absolute;
}

.actions svg {
  block-size: 3.6rem;
  inline-size: 3.6rem;
}
</style>
