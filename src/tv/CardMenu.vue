<template>
  <Panel
    v-if="menuVideo"
    :key="menuVideo.videoId"
    class="cardMenu"
    :title="lists ? t('App.Save to') : menuVideo.title"
    :options="lists ?? options"
    @close="close"
  />
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import Panel from './Panel.vue'

import store from '../renderer/store/index'
import { blockChannel, canBlockChannel, canMarkNotInterested, markNotInterested } from '../renderer/helpers/api/account'
import { showToast } from '../renderer/helpers/utils'
import { menuVideo } from './card-menu'
import { loadSongLists, songOptions } from './music'
import { loadLists } from './playlists'

const { t } = useI18n()
const router = useRouter()

/** The playlists to save to, null: the menu itself */
const lists = ref(null)

const options = computed(() => {
  const { type, videoId, authorId } = menuVideo.value
  if (type === 'song') { return songOptions(menuVideo.value, go, () => { menuVideo.value = null }, saveSong) }
  return [
    { label: t('App.Play'), icon: 'play', choose: () => go(`/watch/${videoId}`) },
    store.getters.getSignedIn && { label: t('App.Save to'), icon: 'yt-bookmark', hasMore: true, choose: async () => { lists.value = await loadLists(videoId) } },
    authorId && { label: t('App.TV.To channel'), icon: 'yt-person-circle', choose: () => go(`/channel/${authorId}`) },
    canMarkNotInterested(videoId) && { label: t('App.Not interested'), icon: 'yt-not-interested', choose: () => tell(markNotInterested, t('App.Not interested taken')) },
    canBlockChannel(videoId) && { label: t('App.Do not recommend channel'), icon: 'circle-xmark', choose: () => tell(blockChannel, t('App.Not interested taken')) }
  ].filter(Boolean)
})

async function saveSong() {
  if (!store.getters.getSignedIn) {
    showToast(t('App.Playlists need account'))
    return
  }
  lists.value = await loadSongLists(menuVideo.value, () => { lists.value = menuVideo.value = null })
}

function close() {
  if (lists.value) { lists.value = null } else { menuVideo.value = null }
}

/** @param {import('vue-router').RouteLocationRaw} path */
function go(path) {
  menuVideo.value = null
  router.push(path)
}

/**
 * @param {(videoId: string) => Promise<void>} send
 * @param {string} thanks
 */
async function tell(send, thanks) {
  const { videoId } = menuVideo.value
  menuVideo.value = null
  try {
    await send(videoId)
    showToast(thanks)
  } catch (error) {
    console.error(error)
    showToast(t('App.Account error'))
  }
}
</script>

<style scoped>
.cardMenu {
  box-shadow: 0 0 0 100vw rgb(0 0 0 / 60%);
  padding-inline-start: 5.4rem;
}
</style>
