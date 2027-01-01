<template>
  <div
    v-if="song"
    class="watch musicPlayer"
    :class="{ hasPanel: panel, hasClip: isVideoPage }"
    data-column
  >
    <div class="screen">
      <div
        class="scene"
        data-column
      >
        <Transition name="light">
          <img
            :key="song.picture"
            class="light"
            :src="resizePicture(song.picture, 60)"
            alt=""
          >
        </Transition>
        <SongVideo
          v-if="hasClip && music.isVideo"
          :id="song.videoId"
          :key="song.videoId"
        />
        <div
          class="player"
          data-column
        >
          <img
            :key="song.picture"
            class="disc"
            :class="{ wide: song.picture.includes('i.ytimg.com') }"
            :src="resizePicture(song.picture, 720)"
            alt=""
          >
          <div
            class="now"
            data-column
          >
            <h1 dir="auto">
              {{ song.title }}
            </h1>
            <p dir="auto">
              {{ [song.artist, song.album ?? music.title].filter(Boolean).join(' • ') }}
            </p>
            <div
              class="line tools"
              data-row
            >
              <button
                class="pill"
                type="button"
                @click="toggleVideo"
              >
                <FontAwesomeIcon :icon="['fas', isVideoOn ? 'images' : 'yt-music-video']" />
                {{ isFinding || isVideoOn && !clip.isShown ? t('App.TV.Video is loading') : isVideoOn ? t('App.TV.Cover') : t('App.TV.Video of the song') }}
              </button>
              <button
                v-for="{ label, icon, act } in tools"
                :key="icon"
                class="round"
                type="button"
                :aria-label="label"
                @click="act"
              >
                <FontAwesomeIcon :icon="['fas', icon]" />
              </button>
            </div>
            <button
              class="bar"
              type="button"
              :aria-label="t('App.Place in the song')"
              @click="togglePlay"
              @keydown="moveOnBar"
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
            <div class="times">
              <span>{{ formatTime(position) }}</span>
              <span>{{ music.duration ? formatTime(music.duration) : song.duration }}</span>
            </div>
            <div
              class="line main"
              data-row
            >
              <button
                v-for="{ key, label, icon, act, isOn, mark } in buttons"
                :key="key"
                class="round"
                :class="key"
                type="button"
                :aria-label="label"
                :aria-pressed="isOn ?? null"
                @click="act"
              >
                <span
                  v-if="key === 'play' && music.isLoading"
                  class="spinner"
                />
                <FontAwesomeIcon
                  v-else
                  :icon="['fas', icon]"
                />
                <span
                  v-if="mark"
                  class="mark"
                >{{ mark }}</span>
              </button>
            </div>
            <button
              class="pill upNext"
              type="button"
              @click="openQueue"
            >
              <FontAwesomeIcon :icon="['fas', 'list']" />
              {{ t('App.Up next') }}
            </button>
          </div>
        </div>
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
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import Panel from './Panel.vue'
import SongVideo from './SongVideo.vue'

import store from '../renderer/store/index'
import { formatDurationAsTimestamp, showToast } from '../renderer/helpers/utils'
import { pageAddress } from '../android/music/addresses'
import { clip, hasClip, wantClip } from '../android/music/clip'
import { resizePicture } from '../android/music/parse'
import {
  hasNext, isGoing, music, playAt, playMix, playNext, playPrevious, playVersion, seek, song, togglePlay, toggleRepeat, toggleShuffle
} from '../android/music/player'
import { SongError } from '../android/music/sound'
import { focusIn } from './focus'
import { loadSongLists } from './music'
import { findVideo } from './song-video'

const SEEK_STEP = 10
/** Only the last place of a held arrow is asked for: every one costs a request */
const SEEK_PAUSE = 400
/** A queue can have hundreds of songs, and the remote goes through all buttons that are there */
const QUEUE_BEFORE = 10
const QUEUE_AFTER = 40

const { t } = useI18n()
const router = useRouter()

/** @type {import('vue').ShallowRef<{ title: string, options: object[] } | null>} */
const panel = shallowRef(null)
const isFinding = ref(false)
/** False for a song without a video: the next one may have one again */
const isVideoOn = computed(() => music.isVideo && (music.isLoading || !!song.value?.clipId || hasClip.value))
/** The layout stays between two videos, else it would jump twice */
const isVideoPage = ref(false)
watch([() => clip.isShown, isVideoOn], ([isShown, isOn]) => { isVideoPage.value = isShown || (isOn && isVideoPage.value) })
/** @type {import('vue').Ref<number | null>} */
const wanted = ref(null)
const position = computed(() => wanted.value ?? music.position)
const progress = computed(() => `${music.duration ? Math.min(100, position.value / music.duration * 100) : 0}%`)
const formatTime = (seconds) => formatDurationAsTimestamp(Math.floor(seconds))

const tools = computed(() => [
  { label: t('App.Start mix'), icon: 'tower-broadcast', act: () => playMix(song.value) },
  { label: t('App.Add to playlist'), icon: 'yt-bookmark', act: save },
  song.value.artistId && { label: t('App.Go to artist'), icon: 'yt-person-circle', act: () => router.push(pageAddress({ browseId: song.value.artistId })) },
  song.value.albumId && { label: t('App.Go to album'), icon: 'music', act: () => router.push(pageAddress({ browseId: song.value.albumId })) }
].filter(Boolean))

/** The same five as on the phone */
const buttons = computed(() => [
  { key: 'shuffle', label: t('App.Shuffle'), icon: 'random', isOn: music.isShuffled, act: toggleShuffle },
  { key: 'previous', label: t('App.Previous song'), icon: 'step-backward', act: playPrevious },
  { key: 'play', label: isGoing.value ? t('App.Pause') : t('App.Play'), icon: isGoing.value ? 'pause' : 'play', act: togglePlay },
  { key: 'following', label: t('App.Next song'), icon: 'step-forward', act: () => { if (hasNext.value) { playNext() } } },
  { key: 'repeat', label: { off: t('App.Repeat off'), all: t('App.Repeat all'), one: t('App.Repeat one') }[music.repeat], icon: 'retweet', isOn: music.repeat !== 'off', mark: music.repeat === 'one' ? '1' : '', act: toggleRepeat }
])

function openQueue() {
  panel.value = {
    title: t('App.Up next'),
    // Read again when another song starts
    get options() {
      const from = Math.max(0, music.index - QUEUE_BEFORE)
      return music.songs.slice(from, music.index + QUEUE_AFTER).map((item, i) => ({
        key: from + i,
        label: item.title,
        note: [item.artist, item.duration].filter(Boolean).join(' • '),
        picture: resizePicture(item.picture, 120),
        isChosen: from + i === music.index,
        choose: () => { if (from + i === music.index) { togglePlay() } else { playAt(from + i) } }
      }))
    }
  }
}

/** The cover, or the video of the song. Another recording brings its own sound */
async function toggleVideo() {
  if (isVideoOn.value) {
    music.isVideo = false
    return
  }
  if (isFinding.value) { return }

  const current = song.value
  isFinding.value = true
  try {
    const id = hasClip.value ? current.clipId || current.videoId : await findVideo(current)
    if (song.value !== current) { return }
    if (!id) {
      showToast(t('App.TV.No video'))
      return
    }
    if (id !== current.videoId && !await playVersion(id)) { return }
    clip.id = id
    wantClip()
  } catch (error) {
    console.warn('No video', current.videoId, error)
    showToast(error instanceof SongError ? t('App.Clip refused') : t('App.Clip does not load'))
  } finally {
    isFinding.value = false
  }
}

// It starts by itself, see clip.js
watch(() => music.isVideo && song.value?.clipId && song.value.clipId !== song.value.videoId, (isOther) => {
  if (!isOther) { return }
  music.isVideo = false
  toggleVideo()
})

async function save() {
  if (!store.getters.getSignedIn) {
    showToast(t('App.Playlists need account'))
    return
  }
  const options = await loadSongLists(song.value, () => { panel.value = null })
  if (options) { panel.value = { title: t('App.Add to playlist'), options } }
}

let seekTimer

/** @param {KeyboardEvent} event */
function moveOnBar(event) {
  const step = { ArrowLeft: -SEEK_STEP, ArrowRight: SEEK_STEP }[event.key]
  if (!step) { return }
  event.preventDefault()
  if (!music.duration) { return }
  wanted.value = Math.max(0, Math.min(position.value + step, music.duration - 1))
  clearTimeout(seekTimer)
  seekTimer = setTimeout(() => {
    seek(wanted.value)
    wanted.value = null
  }, SEEK_PAUSE)
}

// The time of the old song means nothing for the next one
watch(() => song.value?.videoId, () => {
  clearTimeout(seekTimer)
  wanted.value = null
  if (!song.value) { router.replace('/music') }
})

onMounted(() => {
  if (!song.value) {
    router.replace('/music')
    return
  }
  music.isOpen = true
  focusIn(document.querySelector('.musicPlayer .play'))
})
onBeforeUnmount(() => {
  music.isOpen = false
  clearTimeout(seekTimer)
})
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

/* The buttons stay on the screen beside the panel */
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

/* It never stands quite still, for the sake of screens that keep a picture */
.player {
  align-items: center;
  animation: drift 90s ease-in-out infinite alternate;
  display: flex;
  gap: 9.6rem;
  inset: 0 9.6rem;
  position: absolute;
}

@keyframes drift {
  from { translate: -1rem -1rem; }
  to { translate: 1rem 1rem; }
}

.disc {
  aspect-ratio: 1;
  border-radius: 1.8rem;
  box-shadow: 0 1rem 5rem rgb(0 0 0 / 40%);
  flex: none;
  inline-size: 72rem;
  object-fit: cover;
}

.disc.wide {
  aspect-ratio: 16 / 9;
}

.now {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-inline-size: 0;
}

.now h1 {
  font: 700 5.6rem/6.8rem Roboto, sans-serif;
}

.now p {
  color: rgb(255 255 255 / 75%);
  font: 400 3.2rem/4.4rem Roboto, sans-serif;
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.line {
  align-items: center;
  display: flex;
}

.tools {
  gap: 2.4rem;
  margin-block: 4.8rem 6.4rem;
}

.now .bar {
  flex: none;
  inline-size: 100%;
  inset: auto;
  position: relative;
}

.now .times {
  margin-block: 2rem 3.6rem;
}

.main {
  justify-content: space-between;
}

.main .round {
  block-size: 9.6rem;
  inline-size: 9.6rem;
}

.main .round.play {
  background: #fff;
  block-size: 13.2rem;
  color: #0f0f0f;
  inline-size: 13.2rem;
}

.main .round.play:focus {
  outline-offset: 0.8rem;
}

.main .round.play:focus::after {
  inset-block-start: calc(100% + 1.8rem);
}

.main .play svg {
  block-size: 5.4rem;
  inline-size: 5.4rem;
}

.round[aria-pressed='true']:not(:focus) {
  background: rgb(255 255 255 / 40%);
}

.play .spinner {
  block-size: 6rem;
  border-color: rgb(0 0 0 / 20%);
  border-block-start-color: #0f0f0f;
  inline-size: 6rem;
  position: static;
}

.pill {
  align-items: center;
  background: rgb(255 255 255 / 10%);
  border-radius: 3.6rem;
  display: flex;
  flex: none;
  font: 500 2.8rem/3.6rem Roboto, sans-serif;
  gap: 1.8rem;
  padding: 1.8rem 3.6rem;
}

.pill:focus {
  background: #f1f1f1;
  color: #0f0f0f;
}

.pill svg {
  block-size: 3rem;
  inline-size: 3rem;
}

.upNext {
  align-self: center;
  margin-block-start: 6.4rem;
}

/* The video has the whole screen, and everything else gets low */
.hasClip .player {
  align-items: end;
  background: linear-gradient(transparent 55%, rgb(0 0 0 / 85%) 85%);
  inset: -2rem;
  padding: 0 11.6rem 7.4rem;
}

.hasClip .disc {
  display: none;
}

.hasClip .now {
  display: grid;
  grid-template: auto auto / 1fr auto;
}

.hasClip .now > :not(h1, p, .tools) {
  grid-column: 1 / -1;
}

.hasClip h1 {
  font: 700 4rem/4.8rem Roboto, sans-serif;
  -webkit-line-clamp: 1;
  margin-block-end: 0.4rem;
}

.hasClip .now p {
  font: 400 2.6rem/3.6rem Roboto, sans-serif;
}

.hasClip .tools {
  grid-area: 1 / 2 / 3 / 3;
  margin-block: 0 4.8rem;
}

.hasClip .now .times {
  margin-block: 1.6rem 0;
}

.hasClip .main {
  gap: 4.8rem;
  justify-content: center;
  margin-block-start: -2rem;
}

.hasClip .upNext {
  inset: auto 11.6rem 10.4rem auto;
  margin: 0;
  position: absolute;
}
</style>
