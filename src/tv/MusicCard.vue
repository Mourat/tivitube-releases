<template>
  <button
    class="card"
    :class="[kind, { isCurrent }]"
    type="button"
    :aria-current="isCurrent ? 'page' : null"
    @click="open"
    @longpress="openMenu"
    @menu="openMenu"
  >
    <span
      class="picture"
      :class="{ isRound: item.isArtist }"
    >
      <img
        v-if="item.picture"
        :src="resizePicture(item.picture, 400)"
        loading="lazy"
        alt=""
      >
      <span
        v-else
        class="state"
      >
        <FontAwesomeIcon :icon="['fas', 'list']" />
      </span>
      <span
        v-if="isCurrent"
        class="state"
      >
        <FontAwesomeIcon :icon="['fas', isGoing ? 'pause' : 'play']" />
      </span>
      <span
        v-else-if="item.duration"
        class="badge"
      >{{ item.duration }}</span>
    </span>
    <span
      class="title"
      dir="auto"
    >{{ item.title }}</span>
    <span
      class="line"
      dir="auto"
    >{{ item.type === 'song' ? item.artist : item.subtitle }}</span>
  </button>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { computed } from 'vue'
import { useRouter } from 'vue-router'

import { pageAddress } from '../android/music/addresses'
import { resizePicture } from '../android/music/parse'
import { isGoing, song } from '../android/music/player'
import { openCardMenu } from './card-menu'

const props = defineProps({
  /** @type {import('vue').PropType<import('../android/music/parse').Song | import('../android/music/parse').Page>} */
  item: {
    type: Object,
    required: true
  },
  /** @type {import('vue').PropType<'song' | 'video' | 'channel'>} */
  kind: {
    type: String,
    default: 'song'
  }
})

const emit = defineEmits(['play'])
const router = useRouter()

const isCurrent = computed(() => props.item.type === 'song' && props.item.videoId === song.value?.videoId)

function open() {
  if (props.item.type === 'song') { emit('play') } else { router.push(props.item.to ?? pageAddress(props.item)) }
}

/** A song is not prepared as a video is: the next one of the queue always is, so a long press is free for the menu @param {Event} event */
function openMenu(event) {
  if (props.item.type !== 'song') { return }
  event.preventDefault()
  openCardMenu(props.item)
}
</script>

<style scoped>
.card {
  color: #aaa;
  display: flex;
  flex: none;
  flex-direction: column;
  inline-size: var(--card);
}

.picture {
  aspect-ratio: 1;
  background: #272727;
  border-radius: 1.8rem;
  display: block;
  inline-size: 100%;
  margin-block-end: 2rem;
  position: relative;
}

.video .picture {
  aspect-ratio: 16 / 9;
}

.picture.isRound {
  border-radius: 50%;
}

.card:focus .picture {
  outline: 0.8rem solid #f1f1f1;
}

.picture img {
  block-size: 100%;
  border-radius: inherit;
  inline-size: 100%;
  inset: 0;
  object-fit: cover;
  position: absolute;
}

.state {
  align-items: center;
  background: rgb(0 0 0 / 55%);
  border-radius: inherit;
  color: #fff;
  display: flex;
  inset: 0;
  justify-content: center;
  position: absolute;
}

.state svg {
  block-size: 7.2rem;
  inline-size: 7.2rem;
}

.badge {
  background: rgb(0 0 0 / 80%);
  border-radius: 0.8rem;
  color: #fff;
  font: 500 2.4rem/3.6rem Roboto, sans-serif;
  inset: auto 1.2rem 1.2rem auto;
  padding-inline: 1rem;
  position: absolute;
}

.title {
  -webkit-box-orient: vertical;
  display: -webkit-box;
  font: 700 3.2rem/4rem Roboto, sans-serif;
  -webkit-line-clamp: 2;
  margin-block-end: 0.8rem;
  max-inline-size: 100%;
  overflow: hidden;
  overflow-wrap: anywhere;
}

.card:focus .title {
  color: #f1f1f1;
}

.line {
  font: 400 2.4rem/3.4rem Roboto, sans-serif;
  max-inline-size: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.channel {
  align-items: center;
}

.channel .title,
.channel .line {
  text-align: center;
}
</style>
