<template>
  <div class="library">
    <header class="owner">
      <img
        v-if="account.photo"
        class="photo"
        :src="account.photo"
        alt=""
      >
      <h1 dir="auto">
        {{ account.name || $t('App.Library') }}
      </h1>
      <RouterLink
        v-if="!account.signedIn"
        class="filledButton"
        to="/sign-in"
      >
        {{ $t('App.Sign in') }}
      </RouterLink>
    </header>
    <RouterLink
      v-if="isAndroid"
      class="menuRow"
      to="/downloads"
    >
      <FontAwesomeIcon :icon="['fas', 'yt-download']" />
      {{ $t('App.Downloads') }}
    </RouterLink>
    <section
      v-for="{ path, title, items } in shelves"
      :key="path"
    >
      <h2 class="heading">
        <RouterLink :to="path">
          {{ title }}
          <FontAwesomeIcon
            class="arrow"
            :icon="['fas', 'chevron-right']"
          />
        </RouterLink>
      </h2>
      <div
        v-if="items.length > 0"
        class="row"
      >
        <FtListLazyWrapper
          v-for="item in items"
          :key="item.videoId ?? item.playlistId ?? item._id"
          class="card"
          appearance="result"
          :data="item"
          :data-type="item.videoId ? 'video' : 'playlist'"
          layout="grid"
          first-screen
          :use-channels-hidden-preference="false"
          :hide-forbidden-titles="false"
        />
      </div>
      <p
        v-else
        class="empty"
      >
        {{ $t('App.Empty') }}
      </p>
    </section>
    <nav
      v-if="isAndroid"
      class="rows"
    >
      <RouterLink
        v-for="{ path, title, icon } in rows"
        :key="path"
        class="menuRow"
        :to="path"
      >
        <FontAwesomeIcon :icon="['fas', icon]" />
        {{ title }}
      </RouterLink>
      <button
        v-if="account.signedIn"
        class="menuRow"
        type="button"
        @click="signOut"
      >
        <FontAwesomeIcon :icon="['fas', 'arrow-right']" />
        {{ $t('App.Sign out') }}
      </button>
    </nav>
  </div>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { computed, shallowReactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import FtListLazyWrapper from '../../components/FtListLazyWrapper/FtListLazyWrapper.vue'

import store from '../../store/index'

import { getTvPage, TV_PAGES } from '../../helpers/api/account'

const LIMIT = 12
const isAndroid = process.env.IS_ANDROID

const { t } = useI18n()

const account = computed(() => store.getters.getAccount)

/** The first page of each list, only for an account */
const pages = shallowReactive({})

/** What a computer has in its side menu */
const rows = computed(() => [
  { path: '/settings', title: t('App.Settings'), icon: 'yt-gear' },
  { path: '/about', title: t('About.About'), icon: 'circle-info' }
])

function signOut() {
  window.ftElectron.signOut()
}

const shelves = computed(() => account.value.signedIn
  ? [
      { path: '/history', title: t('App.History'), items: videos(TV_PAGES.HISTORY) },
      { path: '/userplaylists', title: t('App.Playlists'), items: (pages[TV_PAGES.PLAYLISTS]?.playlists ?? []).slice(0, LIMIT) },
      { path: '/feed/WL', title: t('App.Watch later'), items: videos(TV_PAGES.WATCH_LATER) },
      { path: '/feed/LL', title: t('App.Liked videos'), items: videos(TV_PAGES.LIKED) }
    ]
  : [
      { path: '/history', title: t('App.History'), items: store.getters.getHistoryCacheSorted.slice(0, LIMIT) },
      { path: '/userplaylists', title: t('App.Playlists'), items: store.getters.getAllPlaylists.slice(0, LIMIT) }
    ])

function videos(page) {
  return (pages[page]?.videos ?? []).filter(({ isShort }) => !isShort).slice(0, LIMIT)
}

watch(() => account.value.signedIn, (signedIn) => {
  if (!signedIn) { return }

  [TV_PAGES.HISTORY, TV_PAGES.PLAYLISTS, TV_PAGES.WATCH_LATER, TV_PAGES.LIKED].forEach(async (page) => {
    try {
      pages[page] = await getTvPage(page)
    } catch (error) {
      console.error(error)
    }
  })
}, { immediate: true })
</script>

<style scoped src="./Library.css" />
