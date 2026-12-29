<template>
  <Feed
    :id="id"
    :key="isSignedOutHome"
    :ask="isSignedOutHome ? askSignedOutHome : null"
  >
    <div
      v-if="hasSearch"
      class="top"
      data-row
    >
      <button
        class="search"
        type="button"
        @click="router.replace('/search')"
      >
        <FontAwesomeIcon :icon="['fas', 'search']" />
        {{ t('App.TV.Search') }}
      </button>
      <img
        class="logo"
        :src="logo"
        :alt="NAME"
      >
    </div>
  </Feed>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import Feed from './Feed.vue'

import logo from '../renderer/assets/img/logo-dark.svg'
import store from '../renderer/store/index'
import { getTvRecommendations, getTvRows, TV_PAGES } from '../renderer/helpers/api/account'

const NAME = 'TiviTube'

const props = defineProps({
  id: {
    type: String,
    required: true
  },
  hasSearch: {
    type: Boolean,
    default: false
  }
})

const { t } = useI18n()
const router = useRouter()

const isSignedOutHome = computed(() => props.id === TV_PAGES.HOME && !store.getters.getSignedIn)

/** YouTube has no Home without an account: the topics, and above them videos similar to the last one that was watched here */
async function askSignedOutHome() {
  const last = store.getters.getHistoryCacheSorted.find(({ isLive }) => !isLive)
  const answers = await Promise.allSettled([
    last ? getTvRecommendations(last.videoId).then(items => [{ title: 'Recommended', kind: 'video', items: items.filter(({ isShort }) => !isShort), continuation: null }]) : [],
    ...['Music', 'Gaming', 'Sports'].map(async (topic) => {
      const { rows } = await getTvRows(TV_PAGES[topic.toUpperCase()])
      return rows.slice(0, 2).map(row => ({ ...row, title: row.title || topic, continuation: null }))
    })
  ])
  const rows = answers.flatMap(({ value }) => value ?? []).filter(({ items }) => items.length > 0)
  if (rows.length === 0) { throw answers.find(({ reason }) => reason)?.reason ?? new Error('No videos for Home') }
  return { rows, continuation: null }
}
</script>

<style scoped>
.top {
  inset: 6.6rem 0 auto 15.6rem;
  position: absolute;
}

.search {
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

.search:focus {
  background: #f1f1f1 !important;
  color: #0f0f0f !important;
}

.search svg {
  block-size: 3.8rem;
  inline-size: 3.8rem;
}

.logo {
  block-size: 4.6rem;
  inset: 1.3rem 10.8rem auto auto;
  position: absolute;
}
</style>
