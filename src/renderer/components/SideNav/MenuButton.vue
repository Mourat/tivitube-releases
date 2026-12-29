<template>
  <div
    class="menuStart"
    @wheel="scrollMenu"
  >
    <button
      class="menuButton"
      :aria-label="label"
      :aria-expanded="isOpen"
      :title="label"
      @click="toggleMenu(route.path)"
    >
      <FontAwesomeIcon :icon="['fas', 'navicon']" />
    </button>
    <RouterLink
      v-if="!hideHeaderLogo"
      class="logo"
      dir="ltr"
      :title="logoTitle"
      :to="landingPage"
    />
    <span
      v-if="!hideHeaderLogo && country"
      class="country"
      :title="t('App.Country of the connection')"
    >
      {{ country }}
    </span>
  </div>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import store from '../../store/index'

import { translateWindowTitle } from '../../helpers/strings'
import { isDrawerOpen, isMenuExpanded, isWatchPath, toggleMenu } from './menu'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()

const isOpen = computed(() => isDrawerOpen.value || (isMenuExpanded() && !isWatchPath(route.path)))
const label = computed(() => isOpen.value ? t('Compact side navigation') : t('Expand side navigation'))

/** Where the menu is on its way to: several turns of the wheel add up */
let target = null

/**
 * The mouse stays here after it has opened the menu, so the wheel moves the menu and not the page
 * @param {WheelEvent} event
 */
function scrollMenu(event) {
  if (!isOpen.value || event.ctrlKey) { return }
  event.preventDefault()

  const panel = document.querySelector(isDrawerOpen.value ? '.navDrawer .panel' : '.sideNav .panel')
  if (target === null) { panel.addEventListener('scrollend', () => { target = null }, { once: true }) }
  const end = panel.scrollHeight - panel.clientHeight
  target = Math.min(Math.max((target ?? panel.scrollTop) + event.deltaY, 0), end)
  // Nothing moves, so there is no `scrollend`
  if (target === panel.scrollTop) { target = null }
  // A wheel turns in steps, a touchpad is smooth by itself
  panel.scrollTo({ top: target ?? panel.scrollTop, behavior: Math.abs(event.deltaY) < 50 ? 'instant' : 'smooth' })
}

/** @type {import('vue').ComputedRef<boolean>} */
const hideHeaderLogo = computed(() => store.getters.getHideHeaderLogo)
/** @type {import('vue').ComputedRef<string | undefined>} */
const country = computed(() => store.getters.getAccount.country)
const landingPage = computed(() => '/' + store.getters.getLandingPage)
const logoTitle = computed(() => t('Go to page', {
  page: translateWindowTitle(router.resolve(landingPage.value).meta.title)
}))
</script>

<style scoped src="./MenuButton.css" />
