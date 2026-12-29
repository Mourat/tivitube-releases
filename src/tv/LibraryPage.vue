<template>
  <SignInHint v-if="!store.getters.getSignedIn" />
  <Feed
    v-else
    id="library"
    :ask="ask"
  >
    <h1 class="pageTitle">
      {{ t('App.TV.Library') }}
    </h1>
  </Feed>
</template>

<script setup>
import { useI18n } from 'vue-i18n'

import Feed from './Feed.vue'
import SignInHint from './SignInHint.vue'

import store from '../renderer/store/index'
import { getTvPage, TV_PAGES } from '../renderer/helpers/api/account'

const { t } = useI18n()

/** The colours of YouTube for TV */
const tiles = [
  { path: '/history', title: t('App.History'), color: '#5b3fa8' },
  { path: '/playlist/WL', title: t('App.Watch later'), color: '#1f63b5' },
  { path: '/playlist/LL', title: t('App.Liked videos'), color: '#b3364b' }
]

/** Each part can fail alone */
async function ask() {
  const [history, later, lists] = await Promise.allSettled([TV_PAGES.HISTORY, TV_PAGES.WATCH_LATER, TV_PAGES.PLAYLISTS].map(id => getTvPage(id)))
  const row = (title, kind, items = []) => ({ title, kind, items, continuation: null })
  return {
    rows: [
      row('', 'tile', tiles),
      row(t('App.History'), 'video', history.value?.videos.filter(({ isShort }) => !isShort)),
      row(t('App.Watch later'), 'video', later.value?.videos.filter(({ isShort }) => !isShort)),
      row(t('App.Playlists'), 'playlist', lists.value?.playlists)
    ].filter(({ items }) => items.length > 0),
    continuation: null
  }
}
</script>
