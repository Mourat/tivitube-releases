<template>
  <div
    class="split"
    data-row
  >
    <h1 class="pageTitle">
      {{ t('App.Settings') }}
    </h1>
    <div
      class="list"
      data-column
      data-chosen
    >
      <button
        v-for="{ name, label } in parts"
        :key="name"
        class="listButton"
        type="button"
        :aria-current="name === part ? 'page' : null"
        @focus="part = name"
        @click="part = name"
      >
        <span>{{ label }}</span>
      </button>
    </div>
    <div class="side settings">
      <p v-if="part === 'about'">
        {{ version }}
      </p>
      <Options
        :key="part"
        :options="options"
      />
    </div>
  </div>
</template>

<script setup>
import { computed, onActivated, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import Options from './Options.vue'

import store from '../renderer/store/index'
import { CONTENT_LANGUAGES } from '../renderer/helpers/api/to-english'
import { showToast } from '../renderer/helpers/utils'
import { sponsorOption } from './settings'

const QUALITIES = ['auto', '2160', '1440', '1080', '720', '480', '360']
const VOLUMES = [0, 10, 15, 20, 30, 50, 75, 100]

const { t } = useI18n()
const router = useRouter()
const part = ref(useRoute().query.part ?? 'playback')
const version = `TiviTube ${process.env.APP_VERSION}`
/** @type {import('vue').Ref<string | null>} the version that can be installed */
const newVersion = ref(null)
const isChecking = ref(false)

/** Asked again after the page of the sign-in */
const yandex = ref({ signedIn: false, login: '' })
const askYandex = async () => { yandex.value = await window.ftElectron.getYandexAccount() }
onActivated(askYandex)

const parts = computed(() => [
  { name: 'account', label: t('App.TV.Account') },
  { name: 'playback', label: t('App.TV.Playback') },
  { name: 'quality', label: t('App.TV.Quality') },
  { name: 'titles', label: t('App.TV.Language of titles') },
  { name: 'original', label: t('App.Original volume') },
  { name: 'voice', label: t('App.Voice volume') },
  { name: 'about', label: t('App.TV.About') }
])

const volumeOptions = (current, action) => VOLUMES.map(value => ({
  label: `${value} %`,
  isChosen: value === current,
  choose: () => store.dispatch(action, value)
}))

/** @param {string} language its name in the language itself */
function nameOfLanguage(language) {
  const name = new Intl.DisplayNames([language], { type: 'language' }).of(language)
  return name[0].toUpperCase() + name.slice(1)
}

const options = computed(() => {
  switch (part.value) {
    case 'account': {
      const { signedIn, name } = store.getters.getAccount
      return [
        signedIn
          ? { label: t('App.Sign out'), note: name, icon: 'yt-person-circle', choose: () => window.ftElectron.signOut() }
          : { label: t('App.Sign in'), icon: 'yt-person-circle', hasMore: true, choose: () => router.push('/sign-in') },
        yandex.value.signedIn
          ? { label: t('App.TV.Yandex sign out'), note: yandex.value.login, icon: 'yt-translate', choose: signOutOfYandex }
          : { label: t('App.Yandex sign in'), note: t('App.Yandex account hint'), icon: 'yt-translate', hasMore: true, choose: () => router.push('/yandex') },
        {
          label: t('App.TV.Play with account'),
          note: t('App.TV.Play with account hint'),
          icon: 'yt-person-circle',
          isChosen: store.getters.getPlayWithAccount,
          choose: () => store.dispatch('updatePlayWithAccount', !store.getters.getPlayWithAccount)
        }
      ]
    }
    case 'playback':
      return [
        sponsorOption(),
        {
          label: t('App.TV.Play the next video'),
          note: t('App.TV.Play the next video hint'),
          icon: 'forward-step',
          isChosen: store.getters.getPlayNextVideo,
          choose: () => store.dispatch('updatePlayNextVideo', !store.getters.getPlayNextVideo)
        },
        {
          label: t('App.Clip autoplay'),
          note: t('App.TV.Clip autoplay hint'),
          icon: 'music',
          isChosen: store.getters.getClipAutoplay,
          choose: () => store.dispatch('updateClipAutoplay', !store.getters.getClipAutoplay)
        }
      ]
    case 'quality':
      return QUALITIES.map(value => ({
        label: value === 'auto' ? t('App.TV.Auto') : `${value}p`,
        isChosen: value === store.getters.getDefaultQuality,
        choose: () => store.dispatch('updateDefaultQuality', value)
      }))
    case 'titles':
      return ['system', ...CONTENT_LANGUAGES].map(value => ({
        label: value === 'system' ? t('App.TV.As in the TV') : nameOfLanguage(value),
        isChosen: value === store.getters.getContentLanguage,
        choose: () => store.dispatch('updateContentLanguage', value)
      }))
    case 'original':
      return volumeOptions(store.getters.getVoiceOverOriginalVolume, 'updateVoiceOverOriginalVolume')
    case 'voice':
      return volumeOptions(store.getters.getVoiceOverVolume, 'updateVoiceOverVolume')
    default:
      return [newVersion.value
        ? { label: t('App.Install update'), note: t('App.Update found', { version: newVersion.value }), icon: 'download', choose: install }
        : { label: t('App.Check for updates'), note: isChecking.value ? t('App.Preparing') : '', icon: 'sync', choose: check }]
  }
})

async function signOutOfYandex() {
  await window.ftElectron.signOutOfYandex()
  await askYandex()
}

async function check() {
  if (isChecking.value) { return }
  isChecking.value = true
  try {
    newVersion.value = await window.ftElectron.checkForUpdate()
    if (!newVersion.value) { showToast(t('App.No updates')) }
  } catch (error) {
    console.error(error)
    showToast(t('App.Update check failed'))
  }
  isChecking.value = false
}

async function install() {
  showToast(t('App.Preparing'))
  try {
    await window.ftElectron.installUpdate()
  } catch (error) {
    console.error(error)
    showToast(t('App.Update check failed'))
  }
}
</script>

<style src="./split.css" />
<style scoped>
.settings {
  box-sizing: border-box;
  padding: 17rem 9.6rem 0 6rem;
}

p {
  font: 500 3.2rem/4rem Roboto, sans-serif;
  margin: 0 0 3rem;
}
</style>
