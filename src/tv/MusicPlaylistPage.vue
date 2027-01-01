<template>
  <MusicList
    :title="playlist?.title ?? ''"
    :subtitle="songs.length > 0 ? t('App.Song count', { count: songs.length }) : ''"
    :picture="songs[0]?.picture"
    is-mixed
    :songs="songs"
    @play="start({ index: songs.indexOf($event) })"
    @play-all="start({ isShuffled: $event })"
  >
    <span
      v-if="isLoading && songs.length === 0"
      class="spinner"
    />
    <p
      v-else-if="error || songs.length === 0"
      class="note"
    >
      {{ error || t('App.Empty playlist') }}
    </p>
  </MusicList>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import MusicList from './MusicList.vue'

import { kept } from '../android/music/kept'
import { playSongs } from '../android/music/player'
import { loadPlaylist, songsOf } from '../android/music/playlists'
import { openPlayer } from './music'

/** A playlist of the user */
const props = defineProps({
  id: {
    type: String,
    required: true
  }
})

const { t } = useI18n()
const playlist = computed(() => kept.playlists[props.id])
const songs = computed(() => playlist.value ? songsOf(playlist.value) : [])
const isLoading = ref(true)
const error = ref('')

/** @param {{ index?: number, isShuffled?: boolean }} options */
function start(options) {
  playSongs(songs.value, { ...options, title: playlist.value.title, from: props.id })
  openPlayer()
}

onMounted(async () => {
  try {
    await loadPlaylist(props.id)
  } catch (reason) {
    console.error(reason)
    error.value = t('App.Load error')
  }
  isLoading.value = false
})
</script>

<style scoped>
.note {
  font: 400 3.2rem/4.4rem Roboto, sans-serif;
  margin-block-start: 24rem;
}
</style>
