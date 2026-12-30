<template>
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
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { computed, onActivated, onDeactivated, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import Keyboard from './Keyboard.vue'

import store from '../renderer/store/index'
import { getInvidiousSearchSuggestions } from '../renderer/helpers/api/invidious'
import { getLocalSearchSuggestions } from '../renderer/helpers/api/local'
import { showToast } from '../renderer/helpers/utils'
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

const emit = defineEmits(['search'])
const { t } = useI18n()

const text = ref(props.query)
const found = ref([])
let timer

const history = computed(() => store.getters.getLatestMatchingSearchHistoryNames(text.value))
const suggestions = computed(() => [...new Set([...history.value, ...found.value])].slice(0, SUGGESTIONS))

watch(text, (value) => {
  clearTimeout(timer)
  found.value = []
  if (!value.trim() || isListening.value) { return }
  timer = setTimeout(async () => {
    try {
      const list = store.getters.getBackendPreference === 'invidious' ? (await getInvidiousSearchSuggestions(value)).suggestions : await getLocalSearchSuggestions(value)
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
  if (query) { emit('search', query) }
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
</style>
