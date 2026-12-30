<template>
  <div
    v-if="song"
    class="watch musicPlayer"
    :class="{ hasPanel: panel, hasControls: isShown }"
    data-column
  >
    <div class="screen">
      <div class="scene">
        <Transition name="light">
          <img
            :key="song.picture"
            class="light"
            :src="resizePicture(song.picture, 60)"
            alt=""
          >
        </Transition>
        <MusicClip
          v-if="hasClip && clip.isWanted"
          :key="song.videoId"
          :song="song"
        />
        <div
          class="now"
          :class="{ isHidden: clip.isShown }"
        >
          <img
            :key="song.picture"
            :src="resizePicture(song.picture, 720)"
            alt=""
          >
          <strong dir="auto">{{ song.title }}</strong>
          <span dir="auto">{{ song.artist }}</span>
        </div>
        <span
          v-if="music.isLoading"
          class="spinner"
        />
      </div>
    </div>

    <div
      v-show="isShown && !panel"
      ref="controls"
      class="controls"
      :class="{ isList }"
      data-column
      @focusin="isList = !!$event.target.closest('.next')"
    >
      <header>
        <h1 dir="auto">
          {{ song.title }}
        </h1>
        <p dir="auto">
          {{ [song.artist, song.album ?? music.title].filter(Boolean).join(' • ') }}
        </p>
      </header>
      <div class="times">
        <span>{{ formatTime(position) }}</span>
        <span>{{ music.duration ? formatTime(music.duration) : song.duration }}</span>
      </div>
      <button
        class="bar"
        type="button"
        :aria-label="t('App.Place in the song')"
        @click="togglePlay"
      >
        <span
          class="played"
          :style="{ inlineSize: progress }"
        />
        <span
          class="knob"
          :style="{ insetInlineStart: progress }"
        />
      </button>
      <div
        class="buttons"
        data-row
      >
        <button
          v-for="{ label, icon, act, isOn, mark, isPlay, isSpace } in buttons"
          :key="isPlay ? 'play' : icon ?? label"
          :class="isSpace ? 'space' : ['round', { play: isPlay }]"
          type="button"
          :disabled="isSpace"
          :aria-label="label"
          :aria-pressed="isOn ?? null"
          @click="act"
        >
          <FontAwesomeIcon
            v-if="icon"
            :icon="['fas', icon]"
          />
          <span
            v-if="mark"
            class="mark"
          >{{ mark }}</span>
        </button>
      </div>
      <div
        class="next songs"
        data-row
        data-chosen
        :style="{ '--index': place }"
        @focusin="place = [...$event.currentTarget.children].indexOf($event.target)"
      >
        <MusicCard
          v-for="{ item, index } in queue"
          :key="index"
          :item="item"
          @play="index === music.index ? togglePlay() : playAt(index)"
        />
      </div>
    </div>

    <Panel
      v-if="panel"
      :key="panel.title"
      :title="panel.title"
      :options="panel.options"
      @close="panel = null"
    />
  </div>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import MusicClip from '../android/music/MusicClip.vue'
import MusicCard from './MusicCard.vue'
import Panel from './Panel.vue'

import store from '../renderer/store/index'
import { formatDurationAsTimestamp, showToast } from '../renderer/helpers/utils'
import { pageAddress } from '../android/music/addresses'
import { clip, hasClip, wantClip } from '../android/music/clip'
import { resizePicture } from '../android/music/parse'
import {
  hasNext, isGoing, music, playAt, playMix, playNext, playPrevious, seek, song, togglePlay, toggleRepeat, toggleShuffle
} from '../android/music/player'
import { focusIn } from './focus'
import { loadSongLists } from './music'
import { closeWithBack } from './navigation'

const HIDE_AFTER = 4000
const SEEK_STEP = 10
/** Only the last place of a held arrow is asked for: every one costs a request */
const SEEK_PAUSE = 400
/** A queue can have hundreds of songs, and the remote goes through all buttons that are there */
const QUEUE_BEFORE = 10
const QUEUE_AFTER = 40

const { t } = useI18n()
const router = useRouter()
const controls = useTemplateRef('controls')

const isShown = ref(false)
const isList = ref(false)
/** @type {import('vue').ShallowRef<{ title: string, options: object[] } | null>} */
const panel = shallowRef(null)
/** @type {import('vue').Ref<number | null>} */
const wanted = ref(null)
const position = computed(() => wanted.value ?? music.position)
const progress = computed(() => `${music.duration ? Math.min(100, position.value / music.duration * 100) : 0}%`)
const formatTime = (seconds) => formatDurationAsTimestamp(Math.floor(seconds))

const queue = computed(() => {
  const from = Math.max(0, music.index - QUEUE_BEFORE)
  return music.songs.slice(from, music.index + QUEUE_AFTER).map((item, i) => ({ item, index: from + i }))
})
/** The card in front, the song that plays until the remote goes on */
const place = ref(0)
watch(() => [music.index, isShown.value], () => { if (!isList.value) { place.value = Math.min(music.index, QUEUE_BEFORE) } }, { immediate: true })

const buttons = computed(() => [
  song.value.artistId && { label: t('App.Go to artist'), icon: 'yt-person-circle', act: () => router.push(pageAddress({ browseId: song.value.artistId })) },
  song.value.albumId && { label: t('App.Go to album'), icon: 'music', act: () => router.push(pageAddress({ browseId: song.value.albumId })) },
  { label: t('App.Start mix'), icon: 'tower-broadcast', act: () => playMix(song.value) },
  { label: 'space1', isSpace: true },
  { label: t('App.Previous song'), icon: 'step-backward', act: playPrevious },
  { label: isGoing.value ? t('App.Pause') : t('App.Play'), icon: isGoing.value ? 'pause' : 'play', isPlay: true, act: togglePlay },
  { label: t('App.Next song'), icon: 'step-forward', act: () => { if (hasNext.value) { playNext() } } },
  { label: 'space2', isSpace: true },
  { label: t('App.Shuffle'), icon: 'random', isOn: music.isShuffled, act: toggleShuffle },
  { label: { off: t('App.Repeat off'), all: t('App.Repeat all'), one: t('App.Repeat one') }[music.repeat], icon: 'retweet', isOn: music.repeat !== 'off', mark: music.repeat === 'one' ? '1' : '', act: toggleRepeat },
  { label: t('App.Add to playlist'), icon: 'yt-bookmark', act: save },
  hasClip.value && { label: t('App.TV.Player screen'), icon: 'images', act: chooseScreen }
].filter(Boolean))

function chooseScreen() {
  const then = (act) => () => {
    panel.value = null
    act()
  }
  panel.value = {
    title: t('App.TV.Player screen'),
    options: [
      { label: t('App.TV.Cover'), icon: 'music', isChosen: !clip.isWanted, choose: then(() => { clip.isWanted = false }) },
      { label: t('App.TV.Part of the video'), icon: 'images', isChosen: clip.isWanted, choose: then(wantClip) },
      { label: t('App.TV.Whole video'), icon: 'yt-music-video', choose: () => router.push(`/watch/${song.value.clipId ?? song.value.videoId}`) }
    ]
  }
}

async function save() {
  if (!store.getters.getSignedIn) {
    showToast(t('App.Playlists need account'))
    return
  }
  const options = await loadSongLists(song.value, () => { panel.value = null })
  if (options) { panel.value = { title: t('App.Add to playlist'), options } }
}

// #region The remote, as on the page of a video

let stopBack = null
let hideTimer
let seekTimer
let isOpening = false

/** Before focus.js. Without the controls the arrows belong to the song @param {KeyboardEvent} event */
function handleKey(event) {
  if (!song.value || panel.value || document.querySelector('.cardMenu')) { return }
  stay()

  const step = { ArrowLeft: -SEEK_STEP, ArrowRight: SEEK_STEP }[event.key]
  if (isShown.value && !(step && document.activeElement?.classList.contains('bar'))) { return }

  if (step) {
    event.preventDefault()
    move(step)
  } else if (['ArrowUp', 'ArrowDown', 'Enter'].includes(event.key)) {
    event.preventDefault()
    if (event.repeat) { return }
    if (event.key === 'Enter') {
      isOpening = true
      togglePlay()
    }
    show(event.key === 'ArrowUp' ? '.bar' : '.play')
  }
}

/** The key that has shown the controls must not press the button that has the focus now. @param {KeyboardEvent} event */
function dropKey(event) {
  if (event.key === 'Enter' && isOpening) {
    isOpening = false
    event.stopImmediatePropagation()
  }
}

/** @param {number} seconds */
function move(seconds) {
  if (!music.duration) { return }
  show('.bar')
  wanted.value = Math.max(0, Math.min(position.value + seconds, music.duration - 1))
  clearTimeout(seekTimer)
  seekTimer = setTimeout(() => {
    seek(wanted.value)
    wanted.value = null
  }, SEEK_PAUSE)
}

/** @param {string} place that gets the focus */
async function show(place) {
  if (!isShown.value) {
    isShown.value = true
    stopBack = closeWithBack(hide)
    await nextTick()
    focusIn(controls.value?.querySelector(place))
  }
  stay()
}

function hide() {
  stopBack?.()
  stopBack = null
  isShown.value = isList.value = false
  document.activeElement?.blur()
}

function stay() {
  clearTimeout(hideTimer)
  hideTimer = setTimeout(() => { if (isGoing.value && !panel.value && !isList.value) { hide() } }, HIDE_AFTER)
}

// Another song has other buttons, and the time of the old one means nothing
watch(() => song.value?.videoId, () => {
  clearTimeout(seekTimer)
  wanted.value = null
  if (!song.value) { router.replace('/music') }
})
// It pauses by itself after the last song
watch(isGoing, stay)

onMounted(() => {
  if (!song.value) {
    router.replace('/music')
    return
  }
  music.isOpen = true
  window.addEventListener('keydown', handleKey, { capture: true })
  window.addEventListener('keyup', dropKey, { capture: true })
})
onBeforeUnmount(() => {
  music.isOpen = false
  window.removeEventListener('keydown', handleKey, { capture: true })
  window.removeEventListener('keyup', dropKey, { capture: true })
  clearTimeout(hideTimer)
  clearTimeout(seekTimer)
  hide()
})

// #endregion
</script>

<style src="./watch.css" />
<style scoped>
.scene {
  block-size: 108rem;
  inline-size: 192rem;
  isolation: isolate;
  position: relative;
  transform-origin: 0 0;
  transition: scale 0.25s ease-out;
}

.hasPanel .scene {
  scale: 0.597;
}

.light {
  block-size: 140%;
  filter: blur(9rem) saturate(1.3);
  inline-size: 120%;
  inset: -20% -10%;
  object-fit: cover;
  opacity: 0.6;
  position: absolute;
  z-index: -1;
}

.light-enter-active,
.light-leave-active {
  transition: opacity 1.2s;
}

.light-enter-from,
.light-leave-to {
  opacity: 0;
}

.scene :deep(.clip) {
  block-size: 100%;
  inline-size: 100%;
  inset: 0;
  object-fit: cover;
  opacity: 0;
  position: absolute;
  transition: opacity 0.8s;
}

.scene :deep(.clip.isShown) {
  opacity: 1;
}

/* It never stands quite still, for the sake of screens that keep a picture */
.now {
  align-items: center;
  animation: drift 90s ease-in-out infinite alternate;
  display: flex;
  flex-direction: column;
  inset: 26rem 20rem auto;
  position: absolute;
  transition: inset 0.25s ease-out, opacity 0.6s;
}

@keyframes drift {
  from { translate: -1rem -1rem; }
  to { translate: 1rem 1rem; }
}

.now.isHidden {
  opacity: 0;
}

.now img {
  block-size: 42rem;
  border-radius: 1.8rem;
  box-shadow: 0 1rem 5rem rgb(0 0 0 / 40%);
  margin-block-end: 4rem;
  max-inline-size: 74.6rem;
  object-fit: cover;
}

.now strong {
  font: 700 4rem/5rem Roboto, sans-serif;
  max-inline-size: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.now span {
  color: rgb(255 255 255 / 70%);
  font: 400 2.8rem/4rem Roboto, sans-serif;
}

/* The controls have the words, and need their place */
.hasControls:not(.hasPanel) .now {
  inset-block-start: 20.5rem;
}

.hasControls:not(.hasPanel) .now :is(strong, span) {
  visibility: hidden;
}

.buttons .space {
  visibility: hidden;
}

.round[aria-pressed='true']:not(:focus) {
  background: rgb(255 255 255 / 40%);
}

.controls .songs {
  --card: 29.7rem;

  display: flex;
  gap: 3.6rem;
  translate: calc(var(--index) * -1 * (var(--card) + 3.6rem)) 0;
}

.controls.isList .songs {
  translate: calc(var(--index) * -1 * (var(--card) + 3.6rem)) -38rem;
}

.songs :deep(.title) {
  font-size: 2.8rem;
  line-height: 3.6rem;
}
</style>
