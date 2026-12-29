<template>
  <Rows
    :rows="rows"
    @page-end="loadMore"
  >
    <div
      class="top"
      data-column
    >
      <button
        v-if="hasVoice"
        class="mic"
        :class="{ isListening }"
        type="button"
        :aria-label="t('App.TV.Voice search')"
        @click="toggleVoice"
      >
        <FontAwesomeIcon :icon="['fas', 'microphone']" />
      </button>
      <p
        class="box"
        :class="{ isEmpty: !text, hasVoice }"
      >
        <FontAwesomeIcon :icon="['fas', 'search']" />
        <span dir="auto">{{ text || (isListening ? t('App.TV.Listening') : t('App.Search')) }}</span>
      </p>
      <div data-row>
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
          @type="text += $event"
          @erase="text = text.slice(0, -1)"
          @clear="text = ''"
          @search="search(text)"
        />
      </div>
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
import { showToast } from '../renderer/helpers/utils'
import { focusIn } from './focus'
import { toResultRows } from './lines'
import { hasVoice, isListening, listenToVoice, stopVoice } from './voice'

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
  if (!value.trim() || isListening.value) { return }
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
  stopVoice()
  clearTimeout(timer)
})

/** @param {string} value */
function search(value) {
  const query = value.trim()
  if (!query) { return }
  if (query === props.query) { load() } else { router.replace(`/search/${encodeURIComponent(query)}`) }
}

/** OK again stops it without a search */
async function toggleVoice() {
  if (isListening.value) {
    stopVoice()
    return
  }
  const before = text.value
  text.value = ''
  try {
    const words = await listenToVoice(value => { text.value = value })
    text.value = words || before
    search(words)
  } catch ({ message }) {
    text.value = before
    showToast(message === 'permission' ? t('App.TV.Voice permission') : message === 'silence' ? t('App.TV.Voice silence') : t('App.TV.Voice error', { error: message }), 6000)
  }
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

/* Left of the box, as on YouTube for TV */
.mic {
  background: #272727 !important;
  block-size: 7.2rem;
  border-radius: 50% !important;
  inline-size: 7.2rem;
  inset: 0 auto auto 0;
  position: absolute;
  text-align: center !important;
}

.mic:focus {
  background: #f1f1f1 !important;
  color: #0f0f0f !important;
}

.mic.isListening {
  background: #f03 !important;
  color: #fff !important;
}

.mic svg {
  block-size: 3.6rem;
  inline-size: 3.6rem;
  vertical-align: middle;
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

.box.hasVoice {
  inline-size: 98.4rem;
  margin-inline-start: 9rem;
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
