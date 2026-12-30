<template>
  <div class="voiceOverSettings">
    <label
      v-for="{ value, label } in modes"
      :key="value"
      class="mode"
    >
      <input
        type="radio"
        :name="id"
        :value="value"
        :checked="value === mode"
        :disabled="value === 'live' && to !== LIVE_VOICE"
        @change="mode = value"
      >
      {{ label }}
    </label>
    <div
      v-if="mode !== undefined"
      class="languages"
    >
      <label
        v-for="{ label, value, options, update } in languages"
        :key="label"
      >
        {{ label }}
        <select
          class="language"
          :value="value"
          @change="update($event.target.value)"
        >
          <option
            v-for="option in options"
            :key="option.value"
            :value="option.value"
          >
            {{ option.name }}
          </option>
        </select>
      </label>
    </div>
    <label
      v-for="{ label, value, update } in volumes"
      :key="update"
      class="volume"
    >
      <span>{{ label }}</span>
      <span>{{ `${value}%` }}</span>
      <input
        type="range"
        min="0"
        max="100"
        step="5"
        :value="value"
        @input="store.dispatch(update, Number($event.target.value))"
      >
    </label>
    <div class="account">
      <template v-if="account.signedIn">
        <span>{{ $t('App.Yandex account') }}</span>
        <bdi>{{ account.login }}</bdi>
        <button
          class="tonalButton"
          type="button"
          :data-settings-search-label="$t('App.Yandex account')"
          @click="signOut"
        >
          {{ $t('App.Sign out') }}
        </button>
      </template>
      <template v-else-if="!isSigningIn">
        <span class="hint">{{ $t('App.Yandex account hint') }}</span>
        <button
          class="tonalButton"
          type="button"
          :data-settings-search-label="$t('App.Yandex account')"
          @click="signIn"
        >
          {{ $t('App.Yandex sign in') }}
        </button>
      </template>
      <template v-else>
        <form
          class="codeForm"
          @submit.prevent="sendCode"
        >
          <label :for="`${id}-code`">{{ $t('App.Yandex code hint') }}</label>
          <input
            :id="`${id}-code`"
            v-model.trim="code"
            class="code"
            type="text"
            autocomplete="off"
            required
          >
          <button
            class="filledButton"
            type="submit"
          >
            {{ $t('App.Sign in') }}
          </button>
        </form>
        <details class="refused">
          <summary>{{ $t('App.Yandex refused.Question') }}</summary>
          <p>{{ $t('App.Yandex refused.Account') }}</p>
          <button
            class="tonalButton"
            type="button"
            @click="openSignIn()"
          >
            {{ $t('App.Yandex refused.Again') }}
          </button>
          <p>{{ $t('App.Yandex refused.Own app') }}</p>
          <button
            class="tonalButton"
            type="button"
            @click="createApp"
          >
            {{ $t('App.Yandex refused.Create button') }}
          </button>
          <form
            class="codeForm"
            @submit.prevent="openSignIn(ownClientId)"
          >
            <label :for="`${id}-client`">{{ $t('App.Yandex refused.Client id') }}</label>
            <input
              :id="`${id}-client`"
              v-model.trim="ownClientId"
              class="code"
              type="text"
              autocomplete="off"
              pattern="[0-9a-f]{32}"
              required
            >
            <button
              class="tonalButton"
              type="submit"
            >
              {{ $t('App.Yandex refused.Get token') }}
            </button>
          </form>
        </details>
      </template>
      <span
        v-if="error"
        class="error"
        role="alert"
      >{{ error }}</span>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'

import store from '../../store/index'

import { getLanguageName, LIVE_VOICE, SPOKEN, VOICES } from '../../helpers/player/voice-languages'
import { copyToClipboard, openExternalLink } from '../../helpers/utils'

const REDIRECT_URI = 'https://oauth.yandex.ru/verification_code'

const { locale, t } = useI18n()
const id = useId()

/**
 * Of the open video. The settings page has no video, so it does not show the choice
 * @type {import('vue').ModelRef<'off' | 'yandex' | 'live' | undefined>}
 */
const mode = defineModel({ type: String, default: undefined })
/** Of the open video too. Empty: Yandex finds out the language of the video itself */
const from = defineModel('from', { type: String, default: '' })
const to = defineModel('to', { type: String, default: LIVE_VOICE })

const languages = computed(() => {
  const withNames = (list) => list.map(value => ({ value, name: getLanguageName(value, locale.value) }))
  return [
    {
      label: t('App.Voice-over from'),
      value: from.value,
      options: [{ value: '', name: t('App.Voice-over detect') }, ...withNames(SPOKEN.filter(language => language !== to.value))],
      update: (language) => { from.value = language }
    },
    { label: t('App.Voice-over to'), value: to.value, options: withNames(VOICES), update: (language) => { to.value = language } }
  ]
})

const modes = computed(() => mode.value === undefined
  ? []
  : [
      { value: 'off', label: t('App.Original sound') },
      { value: 'yandex', label: t('App.Yandex translation') },
      { value: 'live', label: to.value === LIVE_VOICE ? t('App.Yandex live voices') : t('App.Yandex live voices only') }
    ])

const volumes = computed(() => [
  { label: t('App.Original volume'), value: store.getters.getVoiceOverOriginalVolume, update: 'updateVoiceOverOriginalVolume' },
  { label: t('App.Voice volume'), value: store.getters.getVoiceOverVolume, update: 'updateVoiceOverVolume' }
])

const account = ref({ signedIn: false, login: '' })
const isSigningIn = ref(false)
const code = ref('')
const ownClientId = ref('')
const error = ref('')

async function loadAccount() {
  account.value = await window.ftElectron.getYandexAccount()
}

onMounted(loadAccount)

async function signIn() {
  error.value = ''
  code.value = ''
  isSigningIn.value = true
  await openSignIn()
}

async function createApp() {
  await copyToClipboard(REDIRECT_URI)
  openExternalLink('https://oauth.yandex.ru/client/new/id/')
}

/** @param {string} [clientId] without it: the app of voice-over-translation */
async function openSignIn(clientId) {
  error.value = ''
  await window.ftElectron.startYandexSignIn(clientId)
}

async function sendCode() {
  error.value = ''
  try {
    if (!await window.ftElectron.finishYandexSignIn(code.value)) {
      error.value = t('App.Yandex wrong code')
      return
    }
    isSigningIn.value = false
    await loadAccount()
  } catch (reason) {
    console.error(reason)
    error.value = t('App.Sign in failed')
  }
}

async function signOut() {
  await window.ftElectron.signOutOfYandex()
  await loadAccount()
}
</script>

<style scoped src="./VoiceOverSettings.css" />
