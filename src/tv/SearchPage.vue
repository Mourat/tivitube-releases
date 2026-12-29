<template>
  <Rows
    :rows="rows"
    @page-end="loadMore"
  >
    <div
      class="top"
      data-row
    >
      <p
        class="box"
        :class="{ isEmpty: !text }"
      >
        <FontAwesomeIcon :icon="['fas', 'search']" />
        <span dir="auto">{{ text || t('App.Search') }}</span>
      </p>
      <div
        class="suggestions"
        data-column
      >
        <button
          v-for="suggestion in suggestions"
          :key="suggestion"
          class="listButton"
          type="button"
          @click="search(suggestion)"
        >
          <FontAwesomeIcon :icon="['fas', history.includes(suggestion) ? 'yt-history' : 'search']" />
          <span dir="auto">{{ suggestion }}</span>
        </button>
      </div>
      <Keyboard
        ref="keyboard"
        @type="text += $event"
        @erase="text = text.slice(0, -1)"
        @clear="text = ''"
        @search="search(text)"
      />
    </div>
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
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { computed, nextTick, onActivated, onDeactivated, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import Keyboard from './Keyboard.vue'
import Rows from './Rows.vue'

import store from '../renderer/store/index'
import { getInvidiousSearchResults, getInvidiousSearchSuggestions } from '../renderer/helpers/api/invidious'
import { getLocalSearchContinuation, getLocalSearchResults, getLocalSearchSuggestions } from '../renderer/helpers/api/local'
import { focusIn } from './focus'
import { toResultRows } from './lines'

/** Every pause while typing costs a request */
const PAUSE = 500
const SUGGESTIONS = 6

const props = defineProps({
  query: {
    type: String,
    default: ''
  }
})

const { t } = useI18n()
const router = useRouter()

const text = ref(props.query)
const found = ref([])
const results = ref([])
const isLoading = ref(false)
const hasFailed = ref(false)
/** For the next page: what the local API needs, or the number of the page */
let next = null
let timer

const isInvidious = computed(() => store.getters.getBackendPreference === 'invidious')
const history = computed(() => store.getters.getLatestMatchingSearchHistoryNames(text.value))
const suggestions = computed(() => [...new Set([...history.value, ...found.value])].slice(0, SUGGESTIONS))
const rows = computed(() => toResultRows(results.value))

watch(text, (value) => {
  clearTimeout(timer)
  found.value = []
  if (!value.trim()) { return }
  timer = setTimeout(async () => {
    try {
      const list = isInvidious.value ? (await getInvidiousSearchSuggestions(value)).suggestions : await getLocalSearchSuggestions(value)
      if (value === text.value) { found.value = list }
    } catch (error) {
      console.error(error)
    }
  }, PAUSE)
})

// A keyboard that is connected to the TV
const type = ({ key, ctrlKey, altKey, metaKey }) => {
  if (ctrlKey || altKey || metaKey) { return }
  if (key.length === 1) { text.value += key } else if (key === 'Backspace') { text.value = text.value.slice(0, -1) }
}
onActivated(() => window.addEventListener('keydown', type))
onDeactivated(() => {
  window.removeEventListener('keydown', type)
  clearTimeout(timer)
})

/** @param {string} value */
function search(value) {
  const query = value.trim()
  if (!query) { return }
  if (query === props.query) { load() } else { router.replace(`/search/${encodeURIComponent(query)}`) }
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
.top {
  block-size: 55rem;
  margin-block: -12.4rem 6rem;
  position: relative;
}

.box {
  align-items: center;
  background: #272727;
  block-size: 7.2rem;
  border-radius: 3.6rem;
  box-sizing: border-box;
  display: flex;
  font: 500 3.2rem/3.8rem Roboto, sans-serif;
  gap: 2.4rem;
  inline-size: 107.4rem;
  margin: 0;
  padding-inline: 3rem;
}

.box.isEmpty {
  color: #aaa;
}

.box span {
  direction: ltr;
  overflow: hidden;
  white-space: nowrap;
}

.box svg,
.suggestions svg {
  block-size: 3.6rem;
  flex: none;
  inline-size: 3.6rem;
}

.suggestions {
  inline-size: 50rem;
  inset: 11rem auto auto 0;
  position: absolute;
}

.suggestions .listButton {
  block-size: 7rem;
}

.suggestions span {
  overflow: hidden;
  text-overflow: ellipsis;
}

.low {
  inset-block-start: 76rem !important;
}
</style>
