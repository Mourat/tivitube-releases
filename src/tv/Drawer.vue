<template>
  <nav
    class="drawer"
    data-column
    data-chosen
  >
    <button
      v-for="{ path, icon, label, picture } in items"
      :key="path"
      class="listButton"
      type="button"
      :aria-label="label"
      :aria-current="isCurrent(path) ? 'page' : null"
      @click="open(path)"
    >
      <img
        v-if="picture"
        :src="picture"
        alt=""
      >
      <FontAwesomeIcon
        v-else
        :icon="['fas', isCurrent(path) && filled.has(icon) ? `${icon}-filled` : icon]"
      />
      <span class="label">{{ label }}</span>
    </button>
  </nav>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { computed, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import store from '../renderer/store/index'
import { focusIn } from './focus'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()

const filled = new Set(['yt-home', 'yt-shorts', 'yt-subscriptions', 'yt-bookmark', 'yt-music-video', 'yt-gaming', 'yt-trophy', 'yt-news', 'yt-gear', 'yt-person-circle'])

const account = computed(() => store.getters.getAccount)

const items = computed(() => [
  account.value.signedIn
    ? { path: '/settings?part=account', icon: 'yt-person-circle', label: account.value.name, picture: account.value.photo }
    : { path: '/sign-in', icon: 'yt-person-circle', label: t('App.Sign in') },
  { path: '/search', icon: 'search', label: t('App.TV.Search') },
  { path: '/home', icon: 'yt-home', label: t('App.Home') },
  { path: '/shorts', icon: 'yt-shorts', label: 'Shorts' },
  { path: '/library', icon: 'yt-bookmark', label: t('App.TV.Library') },
  { path: '/subscriptions', icon: 'yt-subscriptions', label: t('App.Subscriptions') },
  { path: '/music', icon: 'yt-music-video', label: t('App.Music') },
  { path: '/live', icon: 'yt-live', label: t('App.Live') },
  { path: '/gaming', icon: 'yt-gaming', label: t('App.Gaming') },
  { path: '/sports', icon: 'yt-trophy', label: t('App.Sports') },
  { path: '/news', icon: 'yt-news', label: t('App.News') },
  { path: '/settings', icon: 'yt-gear', label: t('App.Settings') }
])

const isCurrent = (path) => path === route.path || (path !== '/home' && route.path.startsWith(`${path}/`))

/** @param {string} path */
async function open(path) {
  if (path === '/shorts' || path === '/sign-in') { await router.push(path) } else { await router.replace(path) }
  await nextTick()
  focusIn(document.querySelector('main'))
}
</script>

<style scoped>
/* The cards that have moved past the edge disappear behind it */
.drawer {
  background: linear-gradient(to right, #0f0f0f 88%, transparent);
  block-size: 100%;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  inline-size: 14rem;
  inset: 0 auto auto 0;
  overflow: hidden;
  padding: 6.2rem 0 4.8rem 3.3rem;
  position: absolute;
  transition: inline-size 0.25s ease-out;
  z-index: 1;
}

.drawer:focus-within {
  inline-size: 47.7rem;
}

.listButton:first-child {
  margin-block-end: 5.4rem;
}

.listButton:last-child {
  margin-block-start: auto;
}

/* Closed, it shows only icons, and the open page has a filled one */
.drawer:not(:focus-within) .listButton {
  background: none;
}

.listButton svg,
.listButton img {
  block-size: 4.2rem;
  flex: none;
  inline-size: 4.2rem;
}

.listButton img {
  border-radius: 50%;
}

.label {
  opacity: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  transition: opacity 0.2s;
}

.drawer:focus-within .label {
  opacity: 1;
}
</style>
