<template>
  <FtPrompt
    :label="item.title"
    @click="emit('close')"
  >
    <ul class="list">
      <li v-if="item.kind === 'video' && item.state === 'done'">
        <button
          class="listItem songAction"
          type="button"
          @click="choose(openInPlayer)"
        >
          {{ t('App.Open in player') }}
        </button>
      </li>
      <li v-if="item.kind === 'video' && item.state === 'done'">
        <button
          class="listItem songAction"
          type="button"
          @click="choose(showFolder)"
        >
          {{ t('App.Show in folder') }}
        </button>
      </li>
      <li v-if="item.kind === 'video' && item.state === 'done' && !item.extras?.includes('voice') && !['waiting', 'russian'].includes(item.voiceState)">
        <button
          class="listItem songAction"
          type="button"
          @click="choose(addVoice)"
        >
          {{ t('App.Download voice') }}
        </button>
      </li>
      <li v-if="item.kind === 'video' && item.state === 'done' && (!item.extras?.includes('captions') || item.captionsState === 'partial') && item.captionsState !== 'waiting'">
        <button
          class="listItem songAction"
          type="button"
          @click="choose(addCaptions)"
        >
          {{ t('App.Download captions') }}
        </button>
      </li>
      <li v-if="item.state === 'failed'">
        <button
          class="listItem songAction"
          type="button"
          @click="choose(retryItem)"
        >
          {{ t('App.Retry') }}
        </button>
      </li>
      <li>
        <button
          class="listItem songAction"
          type="button"
          @click="choose(removeItem)"
        >
          {{ item.state === 'done' || item.state === 'failed' ? t('App.Remove from downloads') : t('App.Cancel download') }}
        </button>
      </li>
    </ul>
  </FtPrompt>
</template>

<script setup>
import { useI18n } from 'vue-i18n'

import FtPrompt from '../../renderer/components/FtPrompt/FtPrompt.vue'

import { showToast } from '../../renderer/helpers/utils'
import { ask } from '../bridge'
import { addCaptions, addVoice, removeItem, retryItem } from './offline'

const props = defineProps({
  /** @type {import('vue').PropType<import('./rules').Item>} */
  item: {
    type: Object,
    required: true
  }
})
const emit = defineEmits(['close'])
const { t } = useI18n()

/** @param {import('./rules').Item} item */
async function openInPlayer({ id }) {
  if (!await ask('offlinePlay', { video: id })) { showToast(t('App.No player')) }
}

/** Android can open a folder, but not mark a file in it */
async function showFolder() {
  if (!await ask('offlineFolder')) { showToast(t('App.No file manager')) }
}

/** @param {(item: import('./rules').Item) => void} act */
function choose(act) {
  act(props.item)
  emit('close')
}
</script>
