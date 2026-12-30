<template>
  <MusicList
    v-if="page?.header && !page.header.isArtist && songs.length > 0"
    :title="page.header.title"
    :subtitle="[page.header.artist, page.header.subtitle].filter(Boolean).join(' • ')"
    :picture="page.header.picture"
    :songs="songs"
    :artist-id="page.header.artistId"
    @play="start(() => play(songShelf, $event))"
    @play-all="start(() => playAll($event))"
    @more="more"
  />
  <Rows
    v-else
    :rows="rows"
    @page-end="more"
    @row-end="more"
  >
    <template v-if="isHome || ask.params && !id">
      <div
        class="top"
        data-row
      >
        <button
          class="search"
          type="button"
          @click="router.push('/music/search')"
        >
          <FontAwesomeIcon :icon="['fas', 'search']" />
          {{ t('App.TV.Search') }}
        </button>
        <button
          v-if="song"
          class="playing"
          type="button"
          @click="openPlayer"
        >
          <img
            :src="resizePicture(song.picture, 120)"
            alt=""
          >
          <span dir="auto">{{ song.title }}</span>
          <FontAwesomeIcon :icon="['fas', isGoing ? 'pause' : 'play']" />
        </button>
      </div>
      <div
        class="chips"
        data-row
        @focusin="showChip"
      >
        <button
          class="pill"
          type="button"
          @click="router.push('/music/videos')"
        >
          {{ t('App.TV.Music videos') }}
        </button>
        <button
          v-for="chip in chips"
          :key="chip.title"
          class="pill"
          type="button"
          :aria-pressed="chip.isSelected"
          @click="ask.params = chip.to.query.params"
        >
          {{ chip.title }}
        </button>
      </div>
    </template>
    <header
      v-if="page?.header?.isArtist"
      class="artist"
    >
      <img
        v-if="page.header.picture"
        class="banner"
        :src="resizePicture(page.header.picture, 1200)"
        alt=""
      >
      <h1 dir="auto">
        {{ page.header.title }}
      </h1>
      <p dir="auto">
        {{ page.header.description || page.header.subtitle }}
      </p>
      <div data-row>
        <button
          v-if="songs.length > 0"
          class="pill"
          type="button"
          @click="start(() => playAll(true))"
        >
          <FontAwesomeIcon :icon="['fas', 'random']" />
          {{ t('App.Shuffle') }}
        </button>
        <button
          v-if="page.header.mix"
          class="pill"
          type="button"
          @click="start(startMix)"
        >
          <FontAwesomeIcon :icon="['fas', 'tower-broadcast']" />
          {{ t('App.Mix') }}
        </button>
      </div>
    </header>
    <h1
      v-else-if="page?.header"
      class="heading"
      dir="auto"
    >
      {{ page.header.title }}
    </h1>
    <span
      v-if="isLoading"
      class="spinner"
    />
    <div
      v-else-if="error || shelves.length === 0"
      class="hint"
      data-column
    >
      {{ error || t('App.Nothing found') }}
      <button
        v-if="error"
        class="pill"
        type="button"
        @click="load"
      >
        {{ t('App.Retry') }}
      </button>
    </div>
    <template #card="{ item, row }">
      <MusicCard
        :item="item"
        :kind="row.kind"
        @play="start(() => play(row.shelf, item))"
      />
    </template>
  </Rows>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { computed, nextTick, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import MusicCard from './MusicCard.vue'
import MusicList from './MusicList.vue'
import Rows from './Rows.vue'

import { useMusicPage } from '../android/music/page'
import { resizePicture } from '../android/music/parse'
import { isGoing, song } from '../android/music/player'
import { focusIn } from './focus'
import { toMusicRows } from './lines'
import { openPlayer } from './music'

const props = defineProps({
  id: {
    type: String,
    default: ''
  },
  params: {
    type: String,
    default: undefined
  }
})

const { t } = useI18n()
const router = useRouter()

/** The moods change here and not in the address, so that the focus stays with them */
const ask = reactive({ id: props.id, params: props.params, query: '', kind: undefined })
const { chips, continuation, error, isHome, isLoading, isLoadingMore, load, loadMore, ownPlaylists, page, play, playAll, shelves, songs, startMix } = useMusicPage(ask)

/** The tracks of an album */
const songShelf = computed(() => shelves.value.find(shelf => !shelf.isRow))
const rows = computed(() => [
  ...isHome.value && ownPlaylists.value.length > 0 ? [{ title: t('App.My playlists'), kind: 'song', items: ownPlaylists.value, continuation: null }] : [],
  ...toMusicRows(shelves.value, continuation.value, t('App.Show all'))
])

function more() { if (continuation.value && !isLoadingMore.value) { loadMore() } }

/** @param {() => void} act */
function start(act) {
  act()
  openPlayer()
}

/** The chosen mood stays in sight @param {FocusEvent} event */
function showChip({ currentTarget, target }) {
  currentTarget.scrollTo({ left: target.offsetLeft - innerWidth / 3, behavior: 'smooth' })
}

watch(isLoading, async (loads) => {
  await nextTick()
  // The search had the focus only while there was nothing else
  if (!loads && document.activeElement?.matches('main .search')) { focusIn(document.querySelector('main .row')) }
})
</script>

<style scoped>
.top {
  align-items: center;
  display: flex;
  gap: 3.6rem;
  inset: 6.6rem 10.8rem auto 15.6rem;
  position: absolute;
}

.search,
.playing {
  align-items: center;
  background: #272727 !important;
  block-size: 7.2rem;
  border-radius: 3.6rem;
  display: flex;
  font: 500 3.2rem/3.8rem Roboto, sans-serif;
  gap: 2.4rem;
  inline-size: 72rem;
  padding-inline: 3rem !important;
}

.search:focus,
.playing:focus {
  background: #f1f1f1 !important;
  color: #0f0f0f !important;
}

.playing {
  margin-inline-start: auto;
  padding-inline-start: 1.2rem !important;
  inline-size: 60rem;
}

.playing img {
  block-size: 5.2rem;
  border-radius: 1rem;
  flex: none;
  inline-size: 5.2rem;
  object-fit: cover;
}

.playing span {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.search svg,
.playing svg {
  block-size: 3.6rem;
  flex: none;
  inline-size: 3.6rem;
}

.chips {
  display: flex;
  gap: 1.8rem;
  margin-block-end: 5rem;
  margin-inline-start: -1rem;
  overflow: hidden;
  padding: 1rem;
}

.chips .pill {
  flex: none;
}

.pill[aria-pressed='true']:not(:focus) {
  background: rgb(255 255 255 / 30%);
}

.pill svg {
  block-size: 3.2rem;
  inline-size: 3.2rem;
  margin-inline-end: 1.2rem;
  vertical-align: -0.5rem;
}

.artist {
  margin-block: 14rem 6rem;
}

.banner {
  block-size: 86rem;
  inline-size: 120rem;
  inset: 0 0 auto auto;
  mask-image: linear-gradient(to right, transparent, #000 60%), linear-gradient(#000 60%, transparent);
  mask-composite: intersect;
  object-fit: cover;
  object-position: 50% 20%;
  opacity: 0.8;
  position: absolute;
  z-index: -1;
}

h1 {
  font: 700 6.4rem/7.2rem Roboto, sans-serif;
  margin: 0;
  max-inline-size: 90rem;
}

.heading {
  font-size: 5.2rem;
  margin-block: -8rem 5rem;
}

.artist p {
  -webkit-box-orient: vertical;
  color: #ccc;
  display: -webkit-box;
  font: 400 2.8rem/3.9rem Roboto, sans-serif;
  -webkit-line-clamp: 3;
  margin: 1.8rem 0 3.6rem;
  max-inline-size: 84rem;
  overflow: hidden;
}

.artist [data-row] {
  display: flex;
  gap: 2.4rem;
}
</style>
