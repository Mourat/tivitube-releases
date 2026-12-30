<template>
  <button
    class="tonalButton offlineButton"
    type="button"
    :aria-label="t('App.Download')"
    :aria-haspopup="true"
    @click="isOpen = true"
  >
    <FontAwesomeIcon
      class="icon"
      :icon="['fas', item?.state === 'done' ? 'check' : 'yt-download']"
    />
    <span>{{ label }}</span>
  </button>
  <OfflineSheet
    v-if="isOpen && item"
    :item="item"
    @close="isOpen = false"
  />
  <FtPrompt
    v-else-if="isOpen"
    :label="t('App.Download')"
    @click="isOpen = false"
  >
    <FtToggleSwitch
      class="offlineSwitch"
      :label="t('App.With voice', { language: getLanguageName(language, locale) })"
      :compact="true"
      :default-value="withVoice"
      @change="setVoice"
    />
    <ul class="list">
      <li
        v-for="{ lines, size } in qualities"
        :key="lines"
      >
        <button
          class="listItem songAction"
          type="button"
          @click="save(lines)"
        >
          <span>{{ `${lines}p` }}<span
            v-if="size"
            class="savedText"
          > {{ size }}</span></span>
        </button>
      </li>
    </ul>
    <p
      v-if="withVoice"
      class="offlineNote"
    >
      {{ t('App.Saved with voice') }}
    </p>
  </FtPrompt>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { buildSabrFormat } from 'googlevideo/utils'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import FtPrompt from '../../renderer/components/FtPrompt/FtPrompt.vue'
import FtToggleSwitch from '../../renderer/components/FtToggleSwitch/FtToggleSwitch.vue'
import OfflineSheet from './OfflineSheet.vue'

import { getAudioFormat, getVideoFormats } from '../../renderer/helpers/downloads'
import { getLanguageName, LIVE_VOICE } from '../../renderer/helpers/player/voice-languages'
import { showToast } from '../../renderer/helpers/utils'
import { getOffered } from '../relay'
import { getItem, getWantedVoice, needsWifi, saveItem } from './offline'
import { linesOf } from './rules'
import { sizeText } from './size'

const VOICE = 'offlineVoice'

const props = defineProps({
  /** @type {import('vue').PropType<Pick<import('./rules').Item, 'id' | 'title' | 'author' | 'authorId' | 'authorPicture' | 'picture' | 'published'>>} */
  video: {
    type: Object,
    required: true
  },
  /** What is chosen under the video @type {import('vue').PropType<{ mode: 'off' | 'yandex' | 'live', from: string, to: string }>} */
  voice: {
    type: Object,
    default: undefined
  }
})

const { locale, t } = useI18n()
const isOpen = ref(false)
const language = computed(() => props.voice?.to || getWantedVoice())
const item = computed(() => getItem('video', props.video.id))

const label = computed(() => {
  switch (item.value?.state) {
    case undefined:
      return t('App.Download')
    case 'done':
      return t('App.In downloads')
    case 'failed':
      return t('App.Download failed')
    default:
      return t('App.Downloading')
  }
})

/** What YouTube has for this video */
const formats = computed(() => {
  // Asked anew each time the sheet opens
  if (!isOpen.value) { return [] }
  const known = getOffered(props.video.id)?.info.streaming_data?.adaptive_formats ?? []
  return known.map(buildSabrFormat)
})
const pictures = computed(() => getVideoFormats(formats.value))
const qualities = computed(() => {
  if (pictures.value.length === 0) { return [1080, 720, 480, 360].map(lines => ({ lines })) }
  const sound = getAudioFormat(formats.value)?.contentLength ?? 0
  return pictures.value.map(format => (
    { lines: linesOf(format), size: format.contentLength ? sizeText(format.contentLength + sound, locale.value) : '' }
  ))
})

// Kept with each video until the user says no: without the internet it cannot be added
const withVoice = ref(localStorage.getItem(VOICE) !== 'no')
/** @param {boolean} value */
function setVoice(value) {
  withVoice.value = value
  localStorage.setItem(VOICE, value ? 'yes' : 'no')
}

/** @param {number} height */
function save(height) {
  isOpen.value = false
  // Yandex gives the ordinary voice where there are no live ones
  const voice = !withVoice.value ? 'off' : props.voice?.mode === 'yandex' || language.value !== LIVE_VOICE ? 'yandex' : 'live'
  saveItem({ ...props.video, kind: 'video', height, voice, voiceFrom: props.voice?.from, voiceTo: language.value })
  showToast(needsWifi.value ? t('App.Waits for wifi') : t('App.Download started'))
}
</script>
