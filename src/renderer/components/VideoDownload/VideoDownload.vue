<template>
  <div
    ref="root"
    class="videoDownload"
    @keydown.esc="isOpen = false"
  >
    <button
      class="tonalButton"
      type="button"
      :title="t('App.Download')"
      :aria-label="t('App.Download')"
      :aria-expanded="isOpen"
      @click="isOpen = !isOpen"
    >
      <FontAwesomeIcon
        class="icon"
        :icon="['fas', 'yt-download']"
      />
      <span v-if="current?.state === 'loading'">{{ percent }}</span>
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
      <button
        v-if="current?.state === 'loading'"
        class="item"
        type="button"
        @click="current.cancel()"
      >
        {{ t('Cancel') }}
      </button>
      <button
        v-if="current?.state === 'done'"
        class="item"
        type="button"
        @click="showFile"
      >
        {{ t('App.Show in folder') }}
      </button>
      <template v-if="current?.state !== 'loading'">
        <button
          v-for="format in formats"
          :key="format.itag"
          class="item"
          type="button"
          @click="download(videoId, title, sabrData, format)"
        >
          <span>{{ format.qualityLabel }}</span>
          <span class="size">{{ sizeOf(format) }}</span>
        </button>
        <button
          class="item"
          type="button"
          @click="download(videoId, title, sabrData, null)"
        >
          {{ t('App.Sound only') }}
        </button>
      </template>
    </div>
  </div>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { computed, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'

import { download, downloads, getVideoFormats } from '../../helpers/downloads'
import { usePopup } from '../../helpers/popup'

const props = defineProps({
  videoId: {
    type: String,
    required: true
  },
  title: {
    type: String,
    required: true
  },
  /** @type {import('vue').PropType<import('../../views/Watch/Watch').SabrData>} */
  sabrData: {
    type: Object,
    required: true
  }
})

const { locale, t } = useI18n()
const root = useTemplateRef('root')
const isOpen = usePopup(root)

const formats = computed(() => getVideoFormats(props.sabrData.formats))
const current = computed(() => downloads[props.videoId])
const percent = computed(() => new Intl.NumberFormat(locale.value, { style: 'percent' }).format(current.value?.progress ?? 0))

const status = computed(() => {
  switch (current.value?.state) {
    case 'loading':
      return t('App.Downloading')
    case 'done':
      return t('App.Downloaded')
    case 'failed':
      return t('App.Download failed')
    default:
      return t('App.Download')
  }
})

/** @param {import('googlevideo/shared-types').SabrFormat} format */
function sizeOf(format) {
  if (!format.contentLength) { return '' }
  return new Intl.NumberFormat(locale.value, { style: 'unit', unit: 'megabyte', maximumFractionDigits: 0 })
    .format(Math.ceil(format.contentLength / 1e6))
}

function showFile() {
  window.ftElectron.showDownload(current.value.fileId)
}
</script>

<style scoped src="./VideoDownload.css" />
