<template>
  <Rows
    :rows="rows"
    @page-end="loadMore"
  >
    <SearchTop
      :query="query"
      @search="search"
    />
    <span
      v-if="isLoading"
      class="spinner low"
    />
    <p
      v-else-if="query && rows.length === 0"
      class="hint low"
    >
      {{ hasFailed ? t('App.Load error') : t('App.Nothing found') }}
    </p>
  </Rows>
</template>

<script setup>
import { computed, nextTick, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import Rows from './Rows.vue'
import SearchTop from './SearchTop.vue'

import store from '../renderer/store/index'
import { getInvidiousSearchResults } from '../renderer/helpers/api/invidious'
import { getLocalSearchContinuation, getLocalSearchResults } from '../renderer/helpers/api/local'
import { focusIn } from './focus'
import { toResultRows } from './lines'

const props = defineProps({
  query: {
    type: String,
    default: ''
  }
})

const { t } = useI18n()
const router = useRouter()

const results = ref([])
const isLoading = ref(false)
const hasFailed = ref(false)
/** For the next page: what the local API needs, or the number of the page */
let next = null

const isInvidious = computed(() => store.getters.getBackendPreference === 'invidious')
const rows = computed(() => toResultRows(results.value))

/** @param {string} value */
function search(value) {
  if (value === props.query) { load() } else { router.replace(`/search/${encodeURIComponent(value)}`) }
}

const settings = () => store.getters.getSearchSettings

onMounted(() => { if (props.query) { load() } })

async function load() {
  isLoading.value = true
  hasFailed.value = false
  if (store.getters.getRememberSearchHistory) { store.dispatch('updateSearchHistoryEntry', { _id: props.query, lastUpdatedAt: Date.now() }) }

  try {
    if (isInvidious.value) {
      results.value = (await getInvidiousSearchResults(props.query, 1, settings())).results ?? []
      next = 2
    } else {
      const page = await getLocalSearchResults(props.query, settings(), store.getters.getShowFamilyFriendlyOnly)
      results.value = page.results
      next = page.continuationData
    }
  } catch (error) {
    console.error(error)
    hasFailed.value = true
  }

  isLoading.value = false
  await nextTick()
  focusIn(document.querySelector('main .row'))
}

async function loadMore() {
  if (!next) { return }
  const from = next
  next = null
  try {
    if (isInvidious.value) {
      const page = (await getInvidiousSearchResults(props.query, from, settings())).results ?? []
      results.value.push(...page)
      next = page.length > 0 ? from + 1 : null
    } else {
      const page = await getLocalSearchContinuation(from)
      results.value.push(...page.results)
      next = page.continuationData
    }
  } catch (error) {
    console.error(error)
    // The next key asks again
    next = from
  }
}
</script>

<style scoped>
.low {
  inset-block-start: 76rem !important;
}
</style>
