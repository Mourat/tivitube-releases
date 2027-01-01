<template>
  <div
    class="shortsControls"
    :style="{ '--color': color }"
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
    <div
      class="side"
      data-column
      @focusin="emit('look')"
    >
      <button
        class="item title"
        type="button"
        @click="emit('describe')"
      >
        <span
          :class="{ grey: !title }"
          dir="auto"
        >{{ title }}</span>
      </button>
      <button
        class="item"
        type="button"
        @click="router.push(`/channel/${channel.id}`)"
      >
        <img
          v-if="channel.thumbnail"
          :src="channel.thumbnail"
          alt=""
        >
        <span
          v-else-if="!channel.name"
          class="grey round"
        />
        <span
          :class="{ grey: !channel.name }"
          dir="auto"
        >{{ channel.name }}</span>
      </button>
      <SubscribeButton
        v-slot="{ isSubscribed }"
        class="item"
        :channel="channel"
      >
        <FontAwesomeIcon :icon="['fas', isSubscribed ? 'check' : 'plus']" />
      </SubscribeButton>
      <div
        class="rounds"
        data-row
      >
        <button
          type="button"
          :aria-label="t('App.Like')"
          :aria-pressed="likeStatus === 'LIKE'"
          :data-note="likes"
          @click="emit('rate', 'LIKE')"
        >
          <FontAwesomeIcon :icon="['fas', likeStatus === 'LIKE' ? 'yt-heart-filled' : 'yt-heart']" />
        </button>
        <button
          type="button"
          :aria-label="t('App.TV.More')"
          :data-note="t('App.TV.More')"
          @click="emit('more')"
        >
          <FontAwesomeIcon :icon="['fas', 'ellipsis-vertical']" />
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import SubscribeButton from './SubscribeButton.vue'

import { colorOf, colorOfCover } from '../android/music/cover'

const props = defineProps({
  videoId: { type: String, required: true },
  title: { type: String, required: true },
  channel: { type: Object, required: true },
  /** How many, in short */
  likes: { type: String, default: '' },
  isPaused: { type: Boolean, required: true },
  /** From 0 to 1 */
  progress: { type: Number, required: true },
  likeStatus: { type: String, default: null },
  getVideo: { type: Function, required: true }
})

const emit = defineEmits(['toggle', 'move', 'rate', 'describe', 'more', 'look'])

const { t } = useI18n()
const router = useRouter()
const video = useTemplateRef('video')

/** The page takes the colour of the cover, then of what plays */
const color = ref('0 0%')
watch(() => props.videoId, async (videoId) => {
  video.value?.focus({ preventScroll: true })
  const found = await colorOfCover(`https://i.ytimg.com/vi/${videoId}/default.jpg`)
  if (videoId === props.videoId) { color.value = found }
}, { immediate: true })

const COLOR_PAUSE = 1500
const colorTimer = setInterval(() => {
  const playing = props.getVideo()
  if (props.isPaused || !(playing?.readyState > 1)) { return }
  try {
    color.value = colorOf(playing)
  } catch {
    // The pixels of a video from another site are closed: the colour of the cover stays
    clearInterval(colorTimer)
  }
}, COLOR_PAUSE)
onBeforeUnmount(() => clearInterval(colorTimer))

onMounted(() => video.value.focus({ preventScroll: true }))

/** @param {KeyboardEvent} event @param {1 | -1} step */
function move(event, step) {
  event.preventDefault()
  emit('move', step)
}
</script>

<style scoped>
.shortsControls {
  inset: 0;
  position: absolute;
}

/* The light lies under the video too, so that it shows behind the round corners */
.shortsControls::before {
  background: linear-gradient(90deg, #0f0f0f, transparent 59.2rem 120rem, #0f0f0f) hsl(var(--color) 15%);
  content: '';
  inset: 0;
  position: absolute;
  transition: background-color 1.5s linear;
  z-index: -1;
}

.video {
  align-items: center;
  block-size: 100vb;
  border-radius: 1.8rem;
  display: flex;
  inline-size: 60.8rem;
  inset: 0 auto auto 59.2rem;
  justify-content: center;
  overflow: hidden;
  position: absolute;
}

/* As round as the video itself */
.video:focus {
  box-shadow: inset 0 0 0 0.6rem rgb(255 255 255 / 45%);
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

.side {
  display: flex;
  flex-direction: column;
  gap: 1.2rem;
  inline-size: 61.2rem;
  inset: auto auto 9.6rem 125.4rem;
  position: absolute;
}

/* The buttons get their shape when the remote comes to them */
.item.item {
  align-items: center;
  background: none;
  block-size: 9rem;
  border-radius: 1.8rem;
  box-sizing: border-box;
  display: flex;
  flex: none;
  font: 500 3rem/4rem Roboto, sans-serif;
  gap: 1.8rem;
  padding-inline: 2.4rem 3.6rem;
}

.item.title {
  block-size: auto;
  font: 700 3.5rem/4.4rem Roboto, sans-serif;
  padding-block: 2.3rem;
  padding-inline-start: 3.6rem;
}

.item span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.title span {
  -webkit-box-orient: vertical;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  overflow-wrap: anywhere;
  white-space: normal;
}

.item .grey {
  block-size: 3.6rem;
  border-radius: 0.9rem;
  display: block;
  inline-size: 30rem;
}

.item .grey.round {
  block-size: 5.4rem;
  border-radius: 50%;
  inline-size: 5.4rem;
}

.item img {
  block-size: 5.4rem;
  border-radius: 50%;
  inline-size: 5.4rem;
}

.item svg {
  block-size: 3.6rem;
  inline-size: 3.6rem;
  padding-inline: 0.9rem;
}

.rounds {
  display: flex;
  gap: 2.4rem;
  padding-inline-start: 1.5rem;
}

.rounds button {
  align-items: center;
  block-size: 7.2rem;
  border-radius: 50%;
  display: flex;
  inline-size: 7.2rem;
  justify-content: center;
  position: relative;
}

.rounds svg {
  block-size: 3.6rem;
  inline-size: 3.6rem;
}

.side:focus-within .item,
.side:focus-within .rounds button {
  background: rgb(255 255 255 / 10%);
}

.side .item:focus,
.side .rounds button:focus {
  background: #f1f1f1;
  color: #0f0f0f;
}

.rounds button:focus::after {
  color: #f1f1f1;
  content: attr(data-note);
  font: 500 2.4rem/3rem Roboto, sans-serif;
  inset: calc(100% + 1rem) auto auto 50%;
  position: absolute;
  translate: -50% 0;
  white-space: nowrap;
}
</style>
