<!-- Shows nothing: loads the videos of the playlist, and finds the one before and the one after -->
<template>
  <span hidden />
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import store from '../../store/index'

import { showToast } from '../../helpers/utils'
import {
  getLocalPlaylist,
  parseLocalPlaylistVideos,
  untilEndOfLocalPlayList,
} from '../../helpers/api/local'
import { getAccountPlaylist, getTvPage, PRIVATE_PLAYLISTS } from '../../helpers/api/account'

const props = defineProps({
  playlistId: {
    type: String,
    required: true,
  },
  playlistType: {
    type: String,
    default: null
  },
  videoId: {
    type: String,
    required: true,
  },
})

const { t } = useI18n()
const router = useRouter()

const playlistItems = shallowRef([])
const index = computed(() => playlistItems.value.findIndex(({ videoId }) => videoId === props.videoId))
const isLast = computed(() => index.value === playlistItems.value.length - 1)

watch(() => props.playlistId, load)

onMounted(() => {
  load()

  navigator.mediaSession.setActionHandler('previoustrack', playPreviousVideo)
  navigator.mediaSession.setActionHandler('nexttrack', playNextVideo)
})

onBeforeUnmount(() => {
  navigator.mediaSession.setActionHandler('previoustrack', null)
  navigator.mediaSession.setActionHandler('nexttrack', null)
})

async function load() {
  const isPrivate = props.playlistType === 'account' || props.playlistId in PRIVATE_PLAYLISTS
  if (isPrivate && await loadFromAccount()) { return }

  try {
    const videos = []
    await untilEndOfLocalPlayList(await getLocalPlaylist(props.playlistId), (page) => {
      videos.push(...parseLocalPlaylistVideos(page.items))
    })
    playlistItems.value = videos
  } catch (error) {
    if (await loadFromAccount()) { return }

    console.error(error)
    showToast(t('App.Load error'))
  }
}

/** @returns {Promise<boolean>} whether the account can see the playlist */
async function loadFromAccount() {
  if (!store.getters.getSignedIn) { return false }

  try {
    const { videos, continuation } = await getAccountPlaylist(props.playlistId)
    await addPagesOfAccount(videos, continuation)
    playlistItems.value = videos
    return true
  } catch (error) {
    console.error(error)
    return false
  }
}

/**
 * @param {any[]} videos the next ones are added to it
 * @param {string | null} continuation
 */
async function addPagesOfAccount(videos, continuation) {
  // shortcut: 10 more pages of 15 videos, load the rest near the end of the list when somebody misses it
  try {
    for (let page = 0; continuation && page < 10; page++) {
      const next = await getTvPage('', continuation)
      videos.push(...next.videos)
      continuation = next.videos.length > 0 ? next.continuation : null
    }
  } catch (error) {
    console.error(error)
  }
}

/** @param {number} position */
function play(position) {
  const video = playlistItems.value[position]
  // The list is not loaded
  if (!video) { return false }

  router.push({ path: `/watch/${video.videoId}`, query: { playlistId: props.playlistId, playlistType: props.playlistType } })
  return true
}

function playNextVideo() {
  if (playlistItems.value.length > 0 && isLast.value) {
    showToast(t('The playlist has ended. Enable loop to continue playing'))
  } else if (play(index.value + 1)) {
    showToast(t('Playing Next Video'))
  }
}

function playPreviousVideo() {
  showToast(t('Playing Previous Video'))
  // Before the first one comes the last one
  play(index.value <= 0 ? playlistItems.value.length - 1 : index.value - 1)
}

defineExpose({
  getFollowing: () => playlistItems.value[index.value + 1],
  playNextVideo,
  playPreviousVideo,
})
</script>
