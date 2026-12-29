<template>
  <div class="downloadsPage">
    <h1>{{ t('App.Downloads') }}</h1>
    <p
      v-if="note"
      class="offlineNote"
      role="status"
    >
      {{ note }}
    </p>
    <template v-if="playlists.length > 0">
      <h2>{{ t('App.Music') }}</h2>
      <RouterLink
        v-for="{ id, title, saved, all } in playlists"
        :key="id"
        class="savedPlaylist"
        :to="`/music/playlist/${id}`"
      >
        <FontAwesomeIcon :icon="['fas', 'yt-music-video']" />
        <span
          class="savedTitle"
          dir="auto"
        >{{ title }}</span>
        <span class="savedText">{{ t('App.Songs saved', { count: saved, all }) }}</span>
      </RouterLink>
      <h2>{{ t('App.Videos') }}</h2>
    </template>
    <div
      v-for="item in savedVideos"
      :key="item.id"
      class="savedVideo"
    >
      <component
        :is="item.state === 'done' ? RouterLink : 'div'"
        class="savedMain"
        :to="`/watch/${item.id}`"
      >
        <span class="savedPicture">
          <img
            v-if="addressOf(item, 'picture') || item.picture"
            :src="addressOf(item, 'picture') || item.picture"
            alt=""
          >
          <span
            v-if="item.duration"
            class="savedLength"
          >{{ formatDurationAsTimestamp(item.duration) }}</span>
        </span>
        <span class="savedTexts">
          <span
            class="savedTitle"
            dir="auto"
          >{{ item.title }}</span>
          <span
            class="savedText"
            dir="auto"
          >{{ item.author }}</span>
          <span class="savedText">{{ stateOf(item) }}</span>
          <span
            v-if="item.state === 'done'"
            class="savedText"
          >{{ t('App.File for players', { state: fileStateOf(item) }) }}</span>
        </span>
      </component>
      <button
        class="savedMore"
        type="button"
        :aria-label="t('App.More')"
        @click="chosen = item"
      >
        <FontAwesomeIcon :icon="['fas', 'ellipsis-v']" />
      </button>
    </div>
    <p
      v-if="savedVideos.length === 0"
      class="offlineNote"
    >
      {{ t('App.No downloads') }}
    </p>
    <OfflineSheet
      v-if="chosen"
      :item="chosen"
      @close="chosen = null"
    />
  </div>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'

import OfflineSheet from './OfflineSheet.vue'

import { formatDurationAsTimestamp } from '../../renderer/helpers/utils'
import { addressOf, getSaved, offline, savedVideos } from './offline'
import { useOfflineNote } from './note'
import { sizeText } from './size'

const { locale, t } = useI18n()
const note = useOfflineNote()

/** @type {import('vue').ShallowRef<import('./rules').Item | null>} */
const chosen = shallowRef(null)

const playlists = computed(() => Object.values(offline.playlists).filter(({ isOffline }) => isOffline).map(({ id, title, songs }) => (
  { id, title, saved: songs.filter(({ videoId }) => getSaved('song', videoId)).length, all: songs.length }
)))

/** @param {import('./rules').Item} item */
function voiceOf(item) {
  if (item.extras?.includes('voice')) { return t('App.Has voice') }
  switch (item.voiceState) {
    case 'waiting': return t('App.Voice waiting')
    case 'failed': return t('App.Voice failed')
    case 'russian': return t('App.Voice not needed')
    // It can be added in the menu
    default: return t('App.No voice')
  }
}

/** @param {import('./rules').Item} item */
function captionsOf(item) {
  switch (item.captionsState) {
    case 'waiting': return t('App.Captions waiting')
    case 'failed': return t('App.Captions failed')
    case 'partial': return t('App.Captions partial')
    case 'none': return t('App.Captions none')
    // They can be added in the menu
    default: return item.extras?.includes('captions') ? t('App.Has captions') : t('App.No captions')
  }
}

/** @param {number} part */
const percentText = (part) => new Intl.NumberFormat(locale.value, { style: 'percent' }).format(part)

/** The app plays the voice beside the video, other players need it as a track in the file @param {import('./rules').Item} item */
function fileStateOf(item) {
  const hasVoice = item.extras?.includes('voice')
  const isVoiceComing = !hasVoice && item.voiceState === 'waiting'
  const percent = isVoiceComing ? 0 : offline.films[item.id] ?? 0
  if (percent === 100) { return t('App.File ready') }
  if (percent < 0) { return hasVoice ? t('App.File without track') : t('App.File failed') }
  return hasVoice || isVoiceComing ? t('App.File track progress', { percent: percentText(percent / 100) }) : t('App.File preparing')
}

/** @param {import('./rules').Item} item */
function stateOf(item) {
  switch (item.state) {
    case 'done':
      return [sizeText(item.size, locale.value), voiceOf(item), captionsOf(item)].filter(Boolean).join(' • ')
    case 'loading':
      return `${t('App.Downloading')} ${percentText(offline.progress)}`
    case 'failed':
      return `${t('App.Download failed')}: ${item.error}`
    default:
      return t('App.Download waiting')
  }
}
</script>
