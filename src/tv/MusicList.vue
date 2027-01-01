<template>
  <div
    class="musicList"
    data-row
  >
    <img
      v-if="picture"
      :key="picture"
      class="back"
      :src="resizePicture(picture, 60)"
      alt=""
    >
    <div class="about">
      <MusicCover
        v-if="picture"
        class="cover"
        :pictures="isMixed ? songs.map(song => song.picture) : [picture]"
        :size="720"
      />
      <h1 dir="auto">
        {{ title }}
      </h1>
      <p dir="auto">
        {{ subtitle }}
      </p>
      <div
        class="actions"
        data-row
      >
        <button
          v-for="{ label, icon, act } in actions"
          :key="icon"
          class="round"
          type="button"
          :aria-label="label"
          @click="act"
        >
          <FontAwesomeIcon :icon="['fas', icon]" />
        </button>
      </div>
    </div>
    <div
      class="tracks"
      data-column
      @focusin="follow"
    >
      <button
        v-for="(item, index) in songs"
        :key="index"
        class="track"
        type="button"
        @click="$emit('play', item)"
        @longpress="openMenu($event, item)"
        @menu="openMenu($event, item)"
      >
        <span class="number">
          <FontAwesomeIcon
            v-if="item.videoId === song?.videoId"
            :icon="['fas', isGoing ? 'volume-high' : 'pause']"
          />
          <template v-else>{{ index + 1 }}</template>
        </span>
        <img
          v-if="isMixed || item.picture !== picture"
          :src="resizePicture(item.picture, 120)"
          loading="lazy"
          alt=""
        >
        <span class="words">
          <span dir="auto">{{ item.title }}</span>
          <span
            v-if="isMixed || item.picture !== picture"
            class="line"
            dir="auto"
          >{{ item.artist }}</span>
        </span>
        <span class="duration">{{ item.duration }}</span>
      </button>
      <slot />
    </div>
  </div>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import MusicCover from './MusicCover.vue'

import { pageAddress } from '../android/music/addresses'
import { resizePicture } from '../android/music/parse'
import { isGoing, song } from '../android/music/player'
import { openCardMenu } from './card-menu'
import { focusIn } from './focus'

/** So near to its end a long list is asked for more */
const FEW = 5

const props = defineProps({
  title: {
    type: String,
    required: true
  },
  subtitle: {
    type: String,
    default: ''
  },
  picture: {
    type: String,
    default: ''
  },
  /** A playlist of the user: its cover is made of those of the songs */
  isMixed: Boolean,
  /** @type {import('vue').PropType<import('../android/music/parse').Song[]>} */
  songs: {
    type: Array,
    required: true
  },
  artistId: {
    type: String,
    default: undefined
  }
})

const emit = defineEmits(['play', 'play-all', 'more'])
const { t } = useI18n()
const router = useRouter()

const actions = computed(() => [
  props.songs.length > 0 && { label: t('App.TV.Play all'), icon: 'play', act: () => emit('play-all', false) },
  props.songs.length > 0 && { label: t('App.Shuffle'), icon: 'random', act: () => emit('play-all', true) },
  props.artistId && { label: t('App.Go to artist'), icon: 'yt-person-circle', act: () => router.push(pageAddress({ browseId: props.artistId })) }
].filter(Boolean))

/** The track with the focus stays near the middle @param {FocusEvent} event */
function follow({ currentTarget, target }) {
  currentTarget.scrollTo({ top: target.offsetTop - innerHeight / 3, behavior: 'smooth' })
  if ([...currentTarget.children].indexOf(target) >= props.songs.length - FEW) { emit('more') }
}

/** @param {Event} event @param {import('../android/music/parse').Song} item */
function openMenu(event, item) {
  event.preventDefault()
  openCardMenu(item)
}

onMounted(() => { focusIn(document.querySelector('.musicList .tracks')) })
</script>

<style scoped>
.musicList {
  block-size: 100%;
  isolation: isolate;
  overflow: hidden;
  position: relative;
}

.back {
  block-size: 100%;
  filter: blur(9rem);
  inline-size: 100%;
  inset: 0;
  object-fit: cover;
  opacity: 0.3;
  position: absolute;
  z-index: -1;
}

.about {
  inline-size: 60rem;
  inset: 14.4rem auto auto 17.2rem;
  position: absolute;
}

.cover {
  background: rgb(255 255 255 / 10%);
  block-size: 50rem;
  border-radius: 1.8rem;
  inline-size: 50rem;
}

h1 {
  -webkit-box-orient: vertical;
  display: -webkit-box;
  font: 700 5.2rem/6rem Roboto, sans-serif;
  -webkit-line-clamp: 2;
  margin: 4rem 0 1.6rem;
  overflow: hidden;
}

p {
  color: #aaa;
  font: 400 2.6rem/3.6rem Roboto, sans-serif;
  margin: 0 0 2.8rem;
}

.actions {
  display: flex;
  gap: 2.4rem;
}

.round {
  align-items: center;
  background: rgb(255 255 255 / 10%) !important;
  block-size: 7.2rem;
  border-radius: 50%;
  display: flex;
  inline-size: 7.2rem;
  justify-content: center;
  position: relative;
}

.round:focus {
  background: #f1f1f1 !important;
  color: #0f0f0f !important;
}

.round:focus::after {
  color: #f1f1f1;
  content: attr(aria-label);
  font: 500 2.2rem/3rem Roboto, sans-serif;
  inset: calc(100% + 1rem) auto auto 0;
  position: absolute;
  white-space: nowrap;
}

.round svg {
  block-size: 3.4rem;
  inline-size: 3.4rem;
}

.tracks {
  box-sizing: border-box;
  inset: 0 9.6rem 0 90rem;
  overflow: hidden;
  padding-block: 12.4rem 40rem;
  position: absolute;
}

.track {
  align-items: center;
  border-radius: 1.4rem;
  box-sizing: border-box;
  color: #ccc !important;
  display: flex;
  font: 500 3.2rem/4rem Roboto, sans-serif;
  gap: 3rem;
  inline-size: 100%;
  margin-block-end: 1.2rem;
  min-block-size: 10.8rem;
  padding: 1rem 4rem 1rem 2rem !important;
}

.track:focus {
  background: #f1f1f1 !important;
  color: #0f0f0f !important;
}

.number {
  flex: none;
  inline-size: 6rem;
  text-align: center;
}

.track img {
  block-size: 8.8rem;
  border-radius: 1rem;
  flex: none;
  inline-size: 8.8rem;
  object-fit: cover;
}

.words {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-inline-size: 0;
}

.words span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.line,
.duration {
  font: 400 2.6rem/3.6rem Roboto, sans-serif;
  opacity: 0.75;
}
</style>
