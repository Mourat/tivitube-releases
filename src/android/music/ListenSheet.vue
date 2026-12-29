<template>
  <FtPrompt
    :label="isListening ? t('App.Listening') : title"
    @click="emit('close')"
  >
    <div class="listenSheet">
      <button
        class="listenButton"
        :class="{ listening: isListening }"
        type="button"
        :disabled="isListening"
        :aria-label="t('App.Recognise song')"
        @click="start"
      >
        <FontAwesomeIcon :icon="['fas', 'microphone']" />
      </button>
      <p role="status">
        {{ isListening ? t('App.Listening hint') : message }}
      </p>
    </div>
  </FtPrompt>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import FtPrompt from '../../renderer/components/FtPrompt/FtPrompt.vue'

import { NoMicrophone, recogniseSong, stopListening } from './recognise'

const emit = defineEmits(['close', 'found'])
const { t } = useI18n()

const isListening = ref(true)
const title = ref('')
const message = ref('')
const abort = new AbortController()

async function start() {
  isListening.value = true
  try {
    const song = await recogniseSong(abort.signal)
    if (abort.signal.aborted) { return }
    if (song) {
      emit('found', `${song.artist} ${song.title}`)
      return
    }
    title.value = t('App.Song not recognised')
    message.value = t('App.Song not recognised hint')
  } catch (error) {
    console.warn('Not recognised', error)
    title.value = t('App.Recognise song')
    message.value = error instanceof NoMicrophone ? t('App.No microphone') : t('App.Recognition failed')
  }
  isListening.value = false
}

onMounted(start)
onBeforeUnmount(() => {
  abort.abort()
  stopListening()
})
</script>
