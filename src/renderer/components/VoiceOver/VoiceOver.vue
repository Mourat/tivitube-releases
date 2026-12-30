<template>
  <div
    ref="root"
    class="voiceOver"
    :class="{ short: isShort }"
    @keydown.esc="isOpen = false"
  >
    <button
      v-if="!isShort"
      class="tonalButton"
      type="button"
      :title="$t('App.Voice-over')"
      :aria-label="$t('App.Voice-over')"
      :aria-expanded="isOpen"
      :aria-pressed="mode !== 'off'"
      @click="isOpen = !isOpen"
    >
      <FontAwesomeIcon
        class="icon"
        :icon="['fas', 'yt-translate']"
      />
      {{ mode === 'off' ? $t('App.Voice-over') : $t('App.Russian') }}
    </button>
    <div
      v-if="isOpen"
      class="menu"
      tabindex="-1"
    >
      <p
        class="status"
        role="status"
      >
        {{ status }}
      </p>
      <VoiceOverSettings v-model="mode" />
    </div>
  </div>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { computed, onBeforeUnmount, ref, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import VoiceOverSettings from '../VoiceOverSettings/VoiceOverSettings.vue'

import { fromTv, useVoiceOver } from '../../helpers/player/voice-over'
import { usePopup } from '../../helpers/popup'

const props = defineProps({
  videoId: {
    type: String,
    required: true
  },
  duration: {
    type: Number,
    required: true
  },
  title: {
    type: String,
    required: true
  },
  /** Null without the sound that Yandex needs for a new translation @type {import('vue').PropType<import('../../views/Watch/Watch').SabrData | null>} */
  sabrData: {
    type: Object,
    default: null
  },
  /** A TV plays the video, and gets the voice with it */
  isCasting: {
    type: Boolean,
    default: false
  },
  /** A short has no button here: the menu of the player opens the voice-over */
  isShort: {
    type: Boolean,
    default: false
  },
  /** @type {import('vue').PropType<() => HTMLVideoElement | undefined>} */
  getVideo: {
    type: Function,
    required: true
  }
})

const { t } = useI18n()
const root = useTemplateRef('root')
const isOpen = usePopup(root)

const { state, start, stop } = useVoiceOver(() => props.getVideo(), () => props.title, () => props.sabrData,
  () => process.env.IS_ANDROID && props.isCasting ? require('../../../android/cast') : null)

/**
 * Only for this video: many videos are in Russian already, so the user turns it on for each one
 * @type {import('vue').Ref<'off' | 'yandex' | 'live'>}
 */
const mode = ref('off')

defineExpose({ mode, open: () => { isOpen.value = true } })

watch(() => props.videoId, async (videoId) => {
  mode.value = 'off'
  if (fromTv.videoId === videoId) { mode.value = fromTv.mode }
  fromTv.videoId = ''
  // The person asked for this translation and has not heard it yet
  const ordered = await window.ftElectron.getTranslationOrder(videoId)
  if (ordered && videoId === props.videoId && mode.value === 'off') { mode.value = ordered }
}, { immediate: true })
// After the TV this component comes up with the voice already chosen
watch(mode, () => start(props.videoId, props.duration, mode.value), { immediate: mode.value !== 'off' })
watch(() => props.isCasting, () => { if (mode.value !== 'off') { start(props.videoId, props.duration, mode.value) } })
onBeforeUnmount(() => {
  if (props.isCasting) { Object.assign(fromTv, { videoId: props.videoId, mode: mode.value }) }
  stop()
})

const status = computed(() => {
  switch (state.status) {
    case 'loading':
      return t('App.Voice-over loading')
    case 'waiting':
      return t('App.Voice-over waiting')
    case 'failed':
      return t('App.Translation failed')
    case 'silent':
      return t('App.Voice-over no answer', { refusal: state.refusal && ` (${state.refusal})` })
    case 'unavailable':
      return t('App.Voice-over unavailable')
    case 'playing':
      if (state.isLive) { return t('App.Voice-over live') }
      if (state.awaitsLive) { return t('App.Voice-over live waiting') }
      if (state.needsAccount && state.isAccountRefused) { return t('App.Voice-over account refused') }
      return state.needsAccount ? t('App.Voice-over needs account') : t('App.Voice-over ordinary')
    default:
      return t('App.Voice-over')
  }
})
</script>

<style scoped src="./VoiceOver.css" />
