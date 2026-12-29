<template>
  <Rows
    :rows="rows"
    :playlist-id="id"
    @page-end="loadMore"
  >
    <header
      v-if="info"
      class="about"
    >
      <h1 dir="auto">
        {{ info.title }}
      </h1>
      <p>{{ info.videoCount ? t('Global.Counts.Video Count', { count: formatNumber(info.videoCount) }, info.videoCount) : '' }}</p>
      <div data-row>
        <button
          v-if="videos.length > 0"
          class="pill"
          type="button"
          @click="$router.push({ path: `/watch/${videos[0].videoId}`, query: { playlistId: id, playlistType: 'account' } })"
        >
          {{ t('App.TV.Play all') }}
        </button>
      </div>
    </header>
    <span
      v-if="isLoading"
      class="spinner"
    />
    <div
      v-else-if="videos.length === 0"
      class="hint"
      data-column
    >
      {{ hasFailed ? t('App.Load error') : t('App.Empty') }}
      <button
        v-if="hasFailed"
        class="pill"
        type="button"
        @click="load"
      >
        {{ t('App.Retry') }}
      </button>
    </div>
  </Rows>
</template>

<script setup>
import { computed, onMounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'

import Rows from './Rows.vue'

import { getAccountPlaylist, getTvPage } from '../renderer/helpers/api/account'
import { formatNumber } from '../renderer/helpers/utils'
import { toLines } from './lines'

const props = defineProps({
  id: {
    type: String,
    required: true
  }
})

const { t } = useI18n()
const info = shallowRef(null)
const videos = ref([])
const isLoading = ref(true)
const hasFailed = ref(false)
let continuation = null

const rows = computed(() => toLines([{ title: '', kind: 'video', items: videos.value, continuation: null }]).filter(({ items }) => items.length > 0))

onMounted(load)

async function load() {
  isLoading.value = true
  hasFailed.value = false
  try {
    const page = await getAccountPlaylist(props.id)
    info.value = page
    videos.value = page.videos
    continuation = page.continuation
  } catch (error) {
    console.error(error)
    hasFailed.value = true
  }
  isLoading.value = false
}

async function loadMore() {
  if (!continuation) { return }
  const next = continuation
  continuation = null
  try {
    const page = await getTvPage('', next)
    videos.value.push(...page.videos)
    continuation = page.continuation
  } catch (error) {
    console.error(error)
    // The next key asks again
    continuation = next
  }
}
</script>

<style scoped>
.about {
  margin-block: -11rem 6rem;
}

h1 {
  font: 700 5.6rem/6.4rem Roboto, sans-serif;
  margin: 0;
}

p {
  color: #aaa;
  font: 400 2.8rem/3.8rem Roboto, sans-serif;
  margin: 1.2rem 0 2.8rem;
}
</style>
