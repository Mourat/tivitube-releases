<template>
  <Panel
    v-if="version && !route.meta.isPlayer"
    :title="t('App.TV.New version', { version })"
    :options="options"
    @close="wait"
  />
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

import Panel from './Panel.vue'

import { showToast } from '../renderer/helpers/utils'
import { isOffered } from '../android/update'

const LOOK_EVERY = 6 * 3_600_000
/** The version that the user put off, and when */
const PUT_OFF = 'updatePutOff'

const { t } = useI18n()
const route = useRoute()
/** @type {import('vue').Ref<string | null>} the newer version, offered when no video is open */
const version = ref(null)
let lookedAt = 0

const options = computed(() => [
  { label: t('App.TV.Update'), note: t('App.TV.Update hint'), icon: 'download', choose: install },
  { label: t('App.TV.Later'), icon: 'clock', choose: wait }
])

async function look() {
  if (Date.now() - lookedAt < LOOK_EVERY) { return }
  lookedAt = Date.now()
  try {
    const found = await window.ftElectron.checkForUpdate()
    version.value = isOffered(found, JSON.parse(localStorage.getItem(PUT_OFF)), Date.now()) ? found : null
  } catch (error) {
    console.error('No answer about a new version', error)
  }
}

function wait() {
  localStorage.setItem(PUT_OFF, JSON.stringify({ version: version.value, at: Date.now() }))
  version.value = null
}

async function install() {
  // Android asks once more, and the user may refuse there
  wait()
  showToast(t('App.TV.Update loads'), 6000)
  try {
    await window.ftElectron.installUpdate()
  } catch (error) {
    console.error(error)
    showToast(t('App.TV.Update failed'))
  }
}

// The app of a TV stays open for days, and its timers stand still while the TV sleeps
const timer = setInterval(look, 600_000)
onMounted(look)
onBeforeUnmount(() => clearInterval(timer))
</script>
