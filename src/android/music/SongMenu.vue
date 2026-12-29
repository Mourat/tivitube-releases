<template>
  <FtPrompt
    v-if="songOfMenu"
    :label="songOfMenu.title"
    @click="close"
  >
    <ul class="list">
      <li
        v-for="{ label, act } in actions"
        :key="label"
      >
        <button
          class="listItem songAction"
          type="button"
          @click="choose(act)"
        >
          {{ label }}
        </button>
      </li>
    </ul>
  </FtPrompt>
  <PlaylistSheet />
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import FtPrompt from '../../renderer/components/FtPrompt/FtPrompt.vue'

import PlaylistSheet from './PlaylistSheet.vue'

import { offline } from '../offline/offline'
import { pageAddress, songOfMenu, songToAdd } from './addresses'
import { addToQueue, music, playMix } from './player'
import { changePlaylist } from './playlists'

const { t } = useI18n()
const router = useRouter()

function close() { songOfMenu.value = null }

/** @param {() => void} act */
function choose(act) {
  close()
  act()
}

/** @param {string} browseId */
function openPage(browseId) {
  music.isOpen = false
  router.push(pageAddress({ browseId }))
}

const actions = computed(() => {
  const { value: song } = songOfMenu
  return [
    { label: t('App.Start mix'), act: () => playMix(song) },
    { label: t('App.Play next'), act: () => addToQueue(song, false) },
    { label: t('App.Add to queue'), act: () => addToQueue(song, true) },
    { label: t('App.Add to playlist'), act: () => { songToAdd.value = song } },
    ...offline.playlists[song.playlistId]?.songs.some(({ videoId }) => videoId === song.videoId)
      ? [{ label: t('App.Remove from playlist'), act: () => changePlaylist(song.playlistId, song, false) }]
      : [],
    ...song.artistId ? [{ label: t('App.Go to artist'), act: () => openPage(song.artistId) }] : [],
    ...song.albumId ? [{ label: t('App.Go to album'), act: () => openPage(song.albumId) }] : []
  ]
})
</script>
