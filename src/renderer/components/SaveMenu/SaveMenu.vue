<template>
  <div class="saveMenu">
    <h2 class="title">
      {{ t('App.Save to') }}
    </h2>
    <ul class="list">
      <li
        v-for="playlist in playlists"
        :key="playlist.playlistId"
      >
        <button
          class="playlist"
          type="button"
          :aria-pressed="playlist.added"
          @click="toggle(playlist)"
        >
          <span
            class="name"
            dir="auto"
          >{{ playlist.title }}</span>
          <FontAwesomeIcon
            class="icon"
            :icon="['fas', playlist.added ? 'yt-bookmark-filled' : 'yt-bookmark']"
          />
        </button>
      </li>
    </ul>
    <button
      class="tonalButton"
      type="button"
      @click="emit('local')"
    >
      {{ t('App.On this computer') }}
    </button>
  </div>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import store from '../../store/index'

import { getPlaylistsForVideo, setInPlaylist } from '../../helpers/api/account'
import { showToast } from '../../helpers/utils'

const props = defineProps({
  videoId: {
    type: String,
    required: true
  }
})

const emit = defineEmits(['local'])

const { t } = useI18n()

/** Shown at once, the marks come with the answer of YouTube */
const playlists = ref([
  { playlistId: 'WL', title: t('App.Watch later'), added: false },
  ...store.getters.getAccountPlaylists.map(({ playlistId, title }) => ({ playlistId, title, added: false }))
])

onMounted(async () => {
  try {
    const known = await getPlaylistsForVideo(props.videoId)
    if (known.length > 0) {
      playlists.value = known.map(playlist => playlist.playlistId === 'WL' ? { ...playlist, title: t('App.Watch later') } : playlist)
    }
  } catch (error) {
    console.error(error)
  }
})

async function toggle(playlist) {
  playlist.added = !playlist.added

  try {
    await setInPlaylist(playlist.playlistId, props.videoId, playlist.added)
    showToast(playlist.added ? t('App.Added') : t('App.Removed'))
  } catch (error) {
    console.error(error)
    playlist.added = !playlist.added
    showToast(t('App.Account error'))
  }
}
</script>

<style scoped src="./SaveMenu.css" />
