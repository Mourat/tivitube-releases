<template>
  <div
    class="tvFeed"
    :style="{ '--columns': videoColumns(width) }"
  >
    <h1
      v-if="title"
      class="feedTitle"
    >
      {{ title }}
    </h1>
    <template v-if="blocks.length > 0 || playlists.length > 0">
      <FtElementList
        v-if="playlists.length > 0"
        :data="playlists"
        display="grid"
      />
      <div class="rows">
        <template
          v-for="({ isShorts, items }, index) in blocks"
          :key="index"
        >
          <ShortsShelf
            v-if="isShorts"
            class="shortsRow"
            :class="{ single: items.length === 1 }"
            :shorts="items"
            :has-heading="false"
            :columns="items.length === 1 ? 1 : shortColumns(width, items.length)"
          />
          <FtElementList
            v-else
            :data="items"
            display="grid"
            :use-channels-hidden-preference="false"
          />
        </template>
      </div>
    </template>
    <FtAutoLoadNextPageWrapper
      v-if="continuation && !isLoading && !failed"
      :ahead="1"
      @load-next-page="loadMore"
    />
    <FtLoader
      v-if="isLoading"
      :fullscreen="blocks.length === 0 && playlists.length === 0"
    />
    <div
      v-else-if="failed"
      class="message"
    >
      <p>{{ $t('App.Load error') }}</p>
      <button
        class="tonalButton"
        type="button"
        @click="loadMore"
      >
        {{ $t('App.Retry') }}
      </button>
    </div>
    <p
      v-else-if="blocks.length === 0 && playlists.length === 0"
      class="message"
    >
      {{ $t('App.Empty') }}
    </p>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'

import FtAutoLoadNextPageWrapper from '../FtAutoLoadNextPageWrapper.vue'
import FtElementList from '../FtElementList/FtElementList.vue'
import FtLoader from '../FtLoader/FtLoader.vue'
import ShortsShelf from '../ShortsShelf/ShortsShelf.vue'

import { arrangeFeed, FIRST_SHORTS } from '../../helpers/feed-order'
import { feedWidth, shortColumns, videoColumns } from '../../helpers/grid-rows'

/** The feed starts with shorts. When the first page has too few of them, it asks for this many more */
const MAX_EXTRA_PAGES = 2

const props = defineProps({
  /** @type {import('vue').PropType<(continuation: string | null) => Promise<import('../../helpers/api/tv-parser').TvPage>>} */
  load: {
    type: Function,
    required: true
  },
  title: {
    type: String,
    default: ''
  }
})

const blocks = shallowRef([])
const playlists = shallowRef([])
const continuation = ref(null)
const isLoading = ref(true)
const failed = ref(false)

const width = ref(feedWidth(window.innerWidth))

const known = new Set()
/** Loaded, but their place in the feed has not come yet */
const waiting = { videos: [], shorts: [] }
let step = 0

onMounted(() => {
  window.addEventListener('resize', updateWidth)
  loadMore()
})
onBeforeUnmount(() => window.removeEventListener('resize', updateWidth))

function updateWidth() {
  width.value = feedWidth(window.innerWidth)
}

async function loadMore() {
  isLoading.value = true
  failed.value = false

  try {
    let extraPages = blocks.value.length === 0 ? MAX_EXTRA_PAGES : 0
    do {
      await loadPage()
    } while (waiting.shorts.length < FIRST_SHORTS && continuation.value && extraPages-- > 0)
  } catch (error) {
    console.error(error)
    failed.value = true
  }

  const next = arrangeFeed(waiting, step)
  step = next.step
  blocks.value = [...blocks.value, ...next.blocks]
  isLoading.value = false
}

async function loadPage() {
  const page = await props.load(continuation.value)
  const newVideos = page.videos.filter(({ videoId }) => !known.has(videoId))

  for (const video of newVideos) {
    known.add(video.videoId)
    waiting[video.isShort ? 'shorts' : 'videos'].push(video)
  }
  playlists.value = [...playlists.value, ...page.playlists]
  // A page without anything new would be asked for again and again
  continuation.value = newVideos.length > 0 || page.playlists.length > 0 ? page.continuation : null
}
</script>

<style scoped src="./TvFeed.css" />
