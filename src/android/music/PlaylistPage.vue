<template>
  <div class="musicPage">
    <header
      v-if="playlist"
      class="musicHeader"
    >
      <h1 dir="auto">
        {{ playlist.title }}
      </h1>
      <p>{{ status }}</p>
      <div
        v-if="songs.length > 0"
        class="headerButtons"
      >
        <PlayButton
          :from="id"
          @play="playSongs(songs, { title: playlist.title, from: id })"
        />
        <button
          class="headerButton"
          type="button"
          @click="playSongs(songs, { title: playlist.title, from: id, isShuffled: true })"
        >
          <FontAwesomeIcon :icon="['fas', 'random']" />
          {{ t('App.Shuffle') }}
        </button>
      </div>
      <FtToggleSwitch
        class="offlineSwitch"
        :label="t('App.Listen offline')"
        :compact="true"
        :default-value="playlist.isOffline"
        @change="setOffline(id, $event)"
      />
      <p
        v-if="playlist.isOffline && note"
        class="offlineNote"
        role="status"
      >
        {{ note }}
      </p>
    </header>
    <div class="rowList">
      <MusicItem
        v-for="(song, index) in songs"
        :key="index"
        :item="song"
        @play="playSongs(songs, { index, title: playlist.title, from: id })"
      />
    </div>
    <FtLoader v-if="isLoading && songs.length === 0" />
    <div
      v-else-if="songs.length === 0"
      class="musicMessage"
    >
      <p>{{ error || t('App.Empty playlist') }}</p>
    </div>
  </div>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import FtLoader from '../../renderer/components/FtLoader/FtLoader.vue'
import FtToggleSwitch from '../../renderer/components/FtToggleSwitch/FtToggleSwitch.vue'
import MusicItem from './MusicItem.vue'
import PlayButton from './PlayButton.vue'

import { getSaved, offline } from '../offline/offline'
import { useOfflineNote } from '../offline/note'
import { playSongs } from './player'
import { loadPlaylist, setOffline, songsOf } from './playlists'

const props = defineProps({
  id: {
    type: String,
    required: true
  }
})

const { t } = useI18n()
const note = useOfflineNote()

const playlist = computed(() => offline.playlists[props.id])
const songs = computed(() => playlist.value ? songsOf(playlist.value) : [])
const isLoading = ref(false)
const error = ref('')

const status = computed(() => {
  const { length } = songs.value
  if (!playlist.value.isOffline || length === 0) { return t('App.Song count', { count: length }) }
  return t('App.Songs saved', { count: songs.value.filter(({ videoId }) => getSaved('song', videoId)).length, all: length })
})

watch(() => props.id, async (id) => {
  error.value = ''
  if (!offline.network.online) { return }
  isLoading.value = true
  try {
    await loadPlaylist(id)
  } catch (reason) {
    console.error(reason)
    if (id === props.id) { error.value = t('App.Account error') }
  }
  isLoading.value = false
}, { immediate: true })
</script>
