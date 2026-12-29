<template>
  <div
    v-if="isBarShown"
    class="musicBar"
  >
    <button
      class="barOpen"
      type="button"
      :aria-label="$t('App.Open player')"
      @click="music.isOpen = true"
    >
      <img
        class="cover"
        :src="resizePicture(song.picture, 144)"
        alt=""
      >
      <span class="texts">
        <span
          class="title"
          dir="auto"
        >{{ song.title }}</span>
        <span
          class="subtitle"
          dir="auto"
        >{{ song.artist }}</span>
      </span>
    </button>
    <button
      class="barButton"
      type="button"
      :aria-label="playLabel"
      @click="togglePlay"
    >
      <FontAwesomeIcon :icon="['fas', isGoing ? 'pause' : 'play']" />
    </button>
    <button
      class="barButton"
      type="button"
      :aria-label="$t('App.Next song')"
      :disabled="!hasNext"
      @click="playNext"
    >
      <FontAwesomeIcon :icon="['fas', 'step-forward']" />
    </button>
    <button
      class="barButton"
      type="button"
      :aria-label="$t('Close')"
      @click="closeMusic"
    >
      <FontAwesomeIcon :icon="['fas', 'xmark']" />
    </button>
    <div
      class="barProgress"
      :style="{ inlineSize: `${progress * 100}%` }"
    />
  </div>
  <Transition name="musicUp">
    <div
      v-if="isMusicShown && music.isOpen"
      ref="full"
      class="musicFull"
      :class="{ hasClip: clip.isShown }"
    >
      <MusicClip
        v-if="hasClip && clip.isWanted"
        :key="song.videoId"
        :song="song"
      />
      <header>
        <button
          class="roundButton"
          type="button"
          :aria-label="$t('Close')"
          @click="music.isOpen = false"
        >
          <FontAwesomeIcon :icon="['fas', 'angle-down']" />
        </button>
        <button
          class="roundButton"
          type="button"
          :aria-label="$t('App.More')"
          @click="songOfMenu = song"
        >
          <FontAwesomeIcon :icon="['fas', 'ellipsis-v']" />
        </button>
      </header>
      <div
        class="coverPlace"
        :class="{ isSwiped: swiped !== 0 }"
        :style="{ '--swiped': `${swiped}px` }"
        @pointerdown="startSwipe"
        @pointermove="moveSwipe"
        @pointerup="endSwipe"
        @pointercancel="cancelSwipe"
      >
        <img
          v-for="{ index, side, picture, videoId } in covers"
          :key="`${index} ${videoId}`"
          class="largeCover"
          :class="{ wide: picture.includes('i.ytimg.com') }"
          :style="{ '--side': side }"
          :src="resizePicture(picture, 1080)"
          alt=""
          draggable="false"
        >
        <div
          v-if="hasClip && !clip.isShown"
          class="clipPlace"
          :class="{ wide: song.picture.includes('i.ytimg.com') }"
        >
          <button
            class="clipButton"
            :class="{ waiting: clip.isWanted }"
            type="button"
            :aria-label="$t('App.Show clip')"
            @click="wantClip"
          >
            <ClipMark />
          </button>
        </div>
      </div>
      <div class="controls">
        <h2 dir="auto">
          {{ song.title }}
        </h2>
        <button
          class="artistName"
          type="button"
          dir="auto"
          :disabled="!song.artistId"
          @click="openArtist"
        >
          {{ song.artist }}
        </button>
        <div class="songChips">
          <button
            class="songChip"
            type="button"
            @click="send('share', { text: `https://music.youtube.com/watch?v=${song.videoId}` })"
          >
            <FontAwesomeIcon :icon="['fas', 'share-alt']" />
            {{ $t('App.Share') }}
          </button>
          <button
            class="songChip"
            type="button"
            @click="playMix(song)"
          >
            <FontAwesomeIcon :icon="['fas', 'tower-broadcast']" />
            {{ $t('App.Mix') }}
          </button>
        </div>
        <input
          class="seek"
          type="range"
          min="0"
          :max="music.duration || 1"
          step="1"
          :value="shownPosition"
          :style="{ '--part': `${(music.duration ? shownPosition / music.duration : 0) * 100}%` }"
          :aria-label="$t('App.Place in the song')"
          :aria-valuetext="formatDurationAsTimestamp(Math.floor(shownPosition))"
          @input="wanted = Number($event.target.value)"
          @change="finishSeek"
        >
        <div class="times">
          <span>{{ formatDurationAsTimestamp(Math.floor(shownPosition)) }}</span>
          <span>{{ music.duration ? formatDurationAsTimestamp(Math.floor(music.duration)) : song.duration }}</span>
        </div>
        <div class="buttons">
          <button
            class="roundButton"
            type="button"
            :aria-label="$t('App.Shuffle')"
            :aria-pressed="music.isShuffled"
            @click="toggleShuffle"
          >
            <FontAwesomeIcon :icon="['fas', 'random']" />
          </button>
          <button
            class="roundButton large"
            type="button"
            :aria-label="$t('App.Previous song')"
            @click="playPrevious"
          >
            <FontAwesomeIcon :icon="['fas', 'step-backward']" />
          </button>
          <button
            class="playButton"
            :class="{ waiting: music.isLoading }"
            type="button"
            :aria-label="playLabel"
            @click="togglePlay"
          >
            <FontAwesomeIcon :icon="['fas', isGoing ? 'pause' : 'play']" />
          </button>
          <button
            class="roundButton large"
            type="button"
            :aria-label="$t('App.Next song')"
            :disabled="!hasNext"
            @click="playNext"
          >
            <FontAwesomeIcon :icon="['fas', 'step-forward']" />
          </button>
          <button
            class="roundButton repeat"
            :class="music.repeat"
            type="button"
            :aria-label="{ off: $t('App.Repeat off'), all: $t('App.Repeat all'), one: $t('App.Repeat one') }[music.repeat]"
            :aria-pressed="music.repeat !== 'off'"
            @click="toggleRepeat"
          >
            <FontAwesomeIcon :icon="['fas', 'retweet']" />
          </button>
        </div>
      </div>
      <button
        class="upNext"
        type="button"
        @click="isQueueOpen = true"
      >
        {{ $t('App.Up next') }}
      </button>
    </div>
  </Transition>
  <Transition name="musicUp">
    <div
      v-if="isQueueOpen && isMusicShown"
      ref="queue"
      class="musicQueue"
    >
      <div class="queueSong">
        <button
          class="barOpen"
          type="button"
          :aria-label="$t('App.Open player')"
          @click="isQueueOpen = false"
        >
          <img
            class="cover"
            :src="resizePicture(song.picture, 144)"
            alt=""
          >
          <span class="texts">
            <span
              class="title"
              dir="auto"
            >{{ song.title }}</span>
            <span
              class="subtitle"
              dir="auto"
            >{{ song.artist }}</span>
          </span>
        </button>
        <button
          class="barButton"
          type="button"
          :aria-label="playLabel"
          @click="togglePlay"
        >
          <FontAwesomeIcon :icon="['fas', isGoing ? 'pause' : 'play']" />
        </button>
      </div>
      <div class="queueSheet">
        <button
          class="queueHead"
          type="button"
          @click="isQueueOpen = false"
        >
          <span>{{ $t('App.Up next') }}</span>
        </button>
        <p
          v-if="music.title"
          class="queueFrom"
        >
          {{ $t('App.Playing from') }}
          <b dir="auto">{{ music.title }}</b>
        </p>
        <div
          ref="queueList"
          class="queueList"
        >
          <MusicItem
            v-for="(item, index) in music.songs"
            :key="index"
            :item="{ ...item, number: '', subtitle: item.artist }"
            :is-current="index === music.index"
            @play="playAt(index)"
          />
        </div>
      </div>
    </div>
  </Transition>
  <SongMenu />
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { computed, ref, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import ClipMark from './ClipMark.vue'
import MusicClip from './MusicClip.vue'
import MusicItem from './MusicItem.vue'
import SongMenu from './SongMenu.vue'

import { formatDurationAsTimestamp } from '../../renderer/helpers/utils'
import { send } from '../bridge'
import { closeWithBack } from '../navigation'
import { pullDownToClose } from '../sheets'
import { pageAddress, songOfMenu } from './addresses'
import { clip, hasClip, wantClip } from './clip'
import { colorOfCover } from './cover'
import { resizePicture } from './parse'
import { nextIndex, swipeStep } from './queue'
import {
  closeMusic, hasNext, isBarShown, isGoing, isMusicShown, music, playAt, playMix, playNext, playPrevious, playSongBefore, seek, song, togglePlay, toggleRepeat, toggleShuffle
} from './player'

const { t } = useI18n()
const router = useRouter()

const isQueueOpen = ref(false)
/** The place under the finger @type {import('vue').Ref<number | null>} */
const wanted = ref(null)
const shownPosition = computed(() => wanted.value ?? music.position)
const progress = computed(() => music.duration ? music.position / music.duration : 0)
/** A song that loads starts by itself */
const playLabel = computed(() => isGoing.value ? t('App.Pause') : t('App.Play'))

/** The background takes the main colour of the cover */
watch(() => song.value?.picture, async (picture) => {
  if (!picture) { return }
  const color = await colorOfCover(picture)
  if (picture === song.value?.picture) { document.documentElement.style.setProperty('--cover-color', color) }
}, { immediate: true })

/** The cover with the ones at both sides of it. The keys stay with the songs, so a new song slides in, with the buttons too */
const covers = computed(() => {
  const next = nextIndex(music.index, music.songs.length, music.repeat)
  const before = music.index - 1
  return [
    // Of two songs that go round, the other one is on both sides
    ...before >= 0 && before !== next ? [{ index: before, side: -1 }] : [],
    { index: music.index, side: 0 },
    ...next >= 0 && next !== music.index ? [{ index: next, side: 1 }] : []
  ].map(cover => ({ ...cover, picture: music.songs[cover.index].picture, videoId: music.songs[cover.index].videoId }))
})

/** Shorter movements are taps */
const SWIPE_START = 10
/** How far the finger has moved the cover */
const swiped = ref(0)
/** @type {{ x: number, y: number, time: number, isActive: boolean } | null} */
let swipe = null

/** @param {PointerEvent} event */
function startSwipe({ clientX: x, clientY: y, timeStamp: time, isPrimary }) {
  if (isPrimary) { swipe = { x, y, time, isActive: false } } else { cancelSwipe() }
}

/** @param {PointerEvent} event */
function moveSwipe({ clientX, clientY }) {
  if (!swipe) { return }
  const distance = clientX - swipe.x
  if (!swipe.isActive) {
    const down = Math.abs(clientY - swipe.y)
    if (Math.max(Math.abs(distance), down) < SWIPE_START) { return }
    // Up and down belongs to the page, which closes
    if (down >= Math.abs(distance)) {
      swipe = null
      return
    }
    swipe.isActive = true
  }
  const hasSong = distance < 0 ? hasNext.value : music.index > 0
  swiped.value = hasSong ? distance : distance / 4
}

/** @param {PointerEvent} event */
function endSwipe({ clientX, timeStamp }) {
  if (swipe?.isActive) {
    const step = swipeStep(clientX - swipe.x, timeStamp - swipe.time, innerWidth)
    if (step > 0) { playNext() } else if (step < 0) { playSongBefore() }
  }
  cancelSwipe()
}

function cancelSwipe() {
  swipe = null
  swiped.value = 0
}

function finishSeek() {
  seek(wanted.value)
  wanted.value = null
}

function openArtist() {
  music.isOpen = false
  router.push(pageAddress({ browseId: song.value.artistId }))
}

/** @param {() => boolean} isOpen @param {() => void} close */
function closesWithBack(isOpen, close) {
  let forget = null
  watch(isOpen, (value) => {
    forget?.()
    forget = value ? closeWithBack(close) : null
  })
}
closesWithBack(() => music.isOpen && isMusicShown.value, () => { music.isOpen = false })
closesWithBack(() => isQueueOpen.value, () => { isQueueOpen.value = false })
watch(() => music.isOpen, (isOpen) => { if (!isOpen) { isQueueOpen.value = false } })

const full = useTemplateRef('full')
const queue = useTemplateRef('queue')
const queueList = useTemplateRef('queueList')
watch(full, (element) => { if (element) { pullDownToClose(element, () => { music.isOpen = false }) } })
watch(queue, (element) => {
  if (!element) { return }
  pullDownToClose(element, () => { isQueueOpen.value = false })
  queueList.value.querySelector('.isCurrent')?.scrollIntoView({ block: 'center' })
})

watch(isBarShown, isShown => document.documentElement.classList.toggle('hasMusic', isShown), { immediate: true })
</script>

<style src="./music.css" />
