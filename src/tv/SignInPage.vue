<template>
  <div class="signIn">
    <h1>{{ t('App.Sign in title') }}</h1>
    <ol>
      <li>
        {{ t('App.TV.Scan') }}
        <strong>{{ ADDRESS }}</strong>
      </li>
      <li>
        {{ steps[1] }}
        <span
          v-if="error"
          role="alert"
        >{{ error }}</span>
        <strong
          v-else
          class="code"
        >{{ code || '···' }}</strong>
        <span
          v-if="isSlow"
          role="alert"
        >{{ t('App.Sign in slow') }}</span>
      </li>
      <li>{{ steps[2] }}</li>
    </ol>
    <img
      :src="qrCode"
      :alt="ADDRESS"
    >
    <p>{{ t('App.Sign in note') }}</p>
    <div data-row>
      <button
        v-if="error"
        class="pill"
        type="button"
        @click="start"
      >
        {{ t('App.New code') }}
      </button>
      <button
        v-else
        class="pill"
        type="button"
        @click="$router.back()"
      >
        {{ t('App.TV.Cancel') }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import qrCode from '../renderer/assets/img/google-device-qr.svg'
import store from '../renderer/store/index'

/** The same address is in the QR code */
const ADDRESS = 'google.com/device'

const { t, tm, rt } = useI18n()
const router = useRouter()

const code = ref('')
const error = ref('')
/** No code for ten seconds: the connection to YouTube is bad or closed */
const isSlow = ref(false)
const steps = computed(() => tm('App.Sign in steps').map(step => rt(step)))

watch(() => store.getters.getAccount, ({ signedIn, error: reason }) => {
  if (signedIn) {
    router.replace('/home')
  } else if (reason) {
    error.value = {
      denied: t('App.Sign in denied'),
      expired: t('App.Sign in expired')
    }[reason] ?? t('App.Sign in failed')
  }
})

onMounted(start)
onBeforeUnmount(() => window.ftElectron.cancelSignIn())

async function start() {
  error.value = ''
  code.value = ''
  const timer = setTimeout(() => { isSlow.value = true }, 10_000)

  try {
    ({ code: code.value } = await window.ftElectron.startSignIn())
  } catch (reason) {
    console.error(reason)
    error.value = t('App.No sign in code')
  } finally {
    clearTimeout(timer)
    isSlow.value = false
  }
}
</script>

<style scoped>
.signIn {
  font: 400 3.4rem/4.8rem Roboto, sans-serif;
  inset: 12rem 14rem auto 20rem;
  position: absolute;
}

h1 {
  font: 700 6.4rem/7.6rem Roboto, sans-serif;
  margin: 0 0 6rem;
}

ol {
  display: flex;
  flex-direction: column;
  gap: 4.8rem;
  inline-size: 86rem;
  margin: 0;
  padding-inline-start: 5rem;
}

strong,
span {
  display: block;
  margin-block-start: 1.2rem;
}

.code {
  font: 700 8.4rem/10rem Roboto, sans-serif;
  letter-spacing: 0.4rem;
}

img {
  background: #fff;
  block-size: 42rem;
  border-radius: 2.4rem;
  box-sizing: border-box;
  inline-size: 42rem;
  inset: 13.6rem 0 auto auto;
  padding: 3rem;
  position: absolute;
}

p {
  color: #aaa;
  font: 400 2.6rem/3.6rem Roboto, sans-serif;
  margin: 6rem 0 4rem;
}
</style>
