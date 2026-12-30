<template>
  <div class="yandex">
    <h1>{{ t('App.Yandex sign in') }}</h1>
    <ol>
      <li>
        {{ steps[0] }}
        <img
          class="qrCode"
          :src="qrCode"
          alt=""
        >
      </li>
      <li>{{ steps[1] }}</li>
      <li>
        {{ steps[2] }}
        <p class="code">
          {{ code || '···' }}
        </p>
        <Keyboard
          class="keys"
          :only="SIGNS"
          :action="t('App.Sign in')"
          @type="type"
          @erase="code = code.slice(0, -1)"
          @clear="code = ''"
          @search="signIn"
        />
        <p
          class="error"
          role="alert"
        >
          {{ error }}
        </p>
      </li>
    </ol>
  </div>
</template>

<script setup>
import { renderSVG } from 'uqr'
import { computed, onActivated, onDeactivated, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import Keyboard from './Keyboard.vue'

import { showToast } from '../renderer/helpers/utils'

/** The codes of Yandex have small Latin letters and digits, at most 16 */
const SIGNS = '1234567890abcdefghijklmnopqrstuvwxyz'
const LENGTH = 16

const { t, tm, rt } = useI18n()
const router = useRouter()

const qrCode = ref('')
const code = ref('')
const error = ref('')
const steps = computed(() => tm('App.TV.Yandex steps').map(step => rt(step)))
let isSending = false

onMounted(async () => { qrCode.value = `data:image/svg+xml,${encodeURIComponent(renderSVG(await window.ftElectron.createYandexSignInLink(), { border: 0 }))}` })

/** @param {string} sign */
function type(sign) {
  error.value = ''
  code.value = (code.value + sign).slice(0, LENGTH)
}

async function signIn() {
  if (!code.value || isSending) { return }
  isSending = true
  error.value = ''
  try {
    if (await window.ftElectron.finishYandexSignIn(code.value)) {
      showToast(t('App.TV.Yandex signed in'))
      router.back()
    } else {
      error.value = t('App.Yandex wrong code')
    }
  } catch (reason) {
    console.error(reason)
    error.value = t('App.Sign in failed')
  }
  isSending = false
}

// A keyboard that is connected to the TV
const typeKey = ({ key, ctrlKey, altKey, metaKey }) => {
  if (ctrlKey || altKey || metaKey) { return }
  if (/^[\da-z]$/i.test(key)) { type(key) } else if (key === 'Backspace') { code.value = code.value.slice(0, -1) }
}
onActivated(() => window.addEventListener('keydown', typeKey))
onDeactivated(() => window.removeEventListener('keydown', typeKey))
</script>

<style scoped>
.yandex {
  font: 400 3.2rem/4.4rem Roboto, sans-serif;
  inset: 12rem auto auto 20rem;
  position: absolute;
}

h1 {
  font: 700 6.4rem/7.6rem Roboto, sans-serif;
  margin: 0 0 6rem;
}

ol {
  display: grid;
  gap: 7rem;
  grid-template-columns: 44rem 40rem 58rem;
  margin: 0;
  padding: 0;
}

li {
  list-style-position: inside;
}

.qrCode {
  background: #fff;
  block-size: 44rem;
  border-radius: 2.4rem;
  box-sizing: border-box;
  display: block;
  inline-size: 44rem;
  margin-block-start: 3rem;
  padding: 3rem;
}

p {
  margin: 0;
}

.code {
  background: #272727;
  border-radius: 1.2rem;
  font: 700 4.4rem/8rem Roboto, sans-serif;
  letter-spacing: 0.3rem;
  margin-block: 3rem 2.4rem;
  text-align: center;
}

.keys {
  inset: auto;
  position: static;
}

.error {
  color: #ff8983;
  font-size: 2.8rem;
  margin-block-start: 2.4rem;
}
</style>
