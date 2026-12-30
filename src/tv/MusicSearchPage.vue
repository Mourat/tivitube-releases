<template>
  <Rows
    class="musicSearch"
    :rows="rows"
    @page-end="more"
    @row-end="more"
  >
    <SearchTop
      :query="query"
      @search="search"
    />
    <div
      v-if="query"
      class="chips"
      data-row
    >
      <button
        v-for="chip in chips"
        :key="chip.title"
        class="pill"
        type="button"
        :aria-pressed="chip.isSelected"
        @click="ask.kind = chip.to.query.kind"
      >
        {{ chip.title }}
      </button>
    </div>
    <span
      v-if="query && isLoading"
      class="spinner low"
    />
    <p
      v-else-if="query && rows.length === 0"
      class="hint low"
    >
      {{ error || t('App.Nothing found') }}
    </p>
    <template #card="{ item, row }">
      <MusicCard
        :item="item"
        :kind="row.kind"
        @play="start(row.shelf, item)"
      />
    </template>
  </Rows>
</template>

<script setup>
import { computed, nextTick, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import MusicCard from './MusicCard.vue'
import Rows from './Rows.vue'
import SearchTop from './SearchTop.vue'

import { useMusicPage } from '../android/music/page'
import { focusIn } from './focus'
import { toMusicRows } from './lines'
import { openPlayer } from './music'

const props = defineProps({
  query: {
    type: String,
    default: ''
  }
})

const { t } = useI18n()
const router = useRouter()

const ask = reactive({ id: '', query: props.query, kind: undefined })
// Without words the page shows only the keyboard. The home of the music is asked for then, which is there already
const { chips, continuation, error, isLoading, isLoadingMore, load, loadMore, play, shelves } = useMusicPage(ask)
const rows = computed(() => props.query ? toMusicRows(shelves.value, continuation.value, t('App.Show all')) : [])

function more() { if (props.query && continuation.value && !isLoadingMore.value) { loadMore() } }

/** @param {string} value */
function search(value) {
  if (value === props.query) { load() } else { router.replace(`/music/search/${encodeURIComponent(value)}`) }
}

/** @param {import('../android/music/parse').Shelf} shelf @param {import('../android/music/parse').Song} song */
function start(shelf, song) {
  play(shelf, song)
  openPlayer()
}

watch(isLoading, async (loads) => {
  if (loads || !props.query) { return }
  await nextTick()
  if (!document.activeElement?.matches('.chips .pill')) { focusIn(document.querySelector('main .row')) }
})
</script>

<style scoped>
.musicSearch {
  background: linear-gradient(var(--search-tint, transparent), transparent 70%);
  transition: background 0.6s;
}

.chips {
  display: flex;
  gap: 1.8rem;
  margin-block: -2rem 5rem;
}

.pill[aria-pressed='true']:not(:focus) {
  background: rgb(255 255 255 / 30%);
}

.low {
  inset-block-start: 80rem !important;
}
</style>
