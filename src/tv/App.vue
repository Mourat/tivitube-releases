<template>
  <div
    class="tv"
    data-row
  >
    <template v-if="isReady">
      <Drawer v-show="!route.meta.isPlayer" />
      <main data-column>
        <RouterView v-slot="{ Component, route: place }">
          <KeepAlive :max="8">
            <component
              :is="Component"
              v-if="!place.meta.isPlayer"
              :key="place.fullPath"
            />
          </KeepAlive>
          <component
            :is="Component"
            v-if="place.meta.isPlayer"
          />
        </RouterView>
      </main>
    </template>
    <CardMenu />
    <UpdateOffer v-if="isReady" />
    <FtToast />
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import FtToast from '../renderer/components/FtToast/FtToast.vue'
import CardMenu from './CardMenu.vue'
import Drawer from './Drawer.vue'
import UpdateOffer from './UpdateOffer.vue'

import store from '../renderer/store/index'
import { showToast } from '../renderer/helpers/utils'
import { listen } from '../android/bridge'
import { followRemote, keepFocus } from './focus'
import { pageOfLink } from './link'
import { followBack } from './navigation'

const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const isReady = ref(false)

onMounted(async () => {
  followRemote()
  keepFocus()
  followBack(router)

  await store.dispatch('grabUserSettings')
  await Promise.all(['grabHistory', 'grabSearchHistoryEntries', 'loadAccount'].map(name => store.dispatch(name)))

  isReady.value = true
  window.ftElectron.handleOpenUrl(openLink)
})

// The video may be closed already
window.addEventListener('translated', ({ detail }) => showToast(detail))

// A TV goes to sleep or shows another app: nothing plays on there
listen('menu', () => { document.activeElement?.dispatchEvent(new CustomEvent('menu')) })
listen('shown', (isShown) => {
  document.documentElement.classList.toggle('isHidden', !isShown)
  if (!isShown) { document.querySelector('video.player')?.pause() }
})

/** @param {string} link that was opened with this app */
function openLink(link) {
  const page = pageOfLink(link)
  if (page) { router.push(page) } else { showToast(t('App.TV.Unknown link')) }
}
</script>

<style src="./tv.css" />
