<template>
  <FtPrompt
    v-if="isCastOpen"
    :label="cast.tv ?? $t('App.Choose TV')"
    @click="isCastOpen = false"
  >
    <div class="castSheet">
      <template v-if="cast.tv !== null">
        <label v-if="cast.volume >= 0">
          {{ $t('App.TV volume') }}
          <input
            type="range"
            min="0"
            max="100"
            :value="cast.volume"
            @change="setTvVolume(Number($event.target.value))"
          >
        </label>
        <p v-if="cast.relay">
          {{ $t('App.Through the phone note') }}
        </p>
        <button
          class="castAction"
          type="button"
          @click="stop"
        >
          {{ $t('App.Stop casting') }}
        </button>
      </template>
      <template v-else>
        <button
          v-for="tv in tvs"
          :key="tv.name + tv.id"
          class="castTv"
          type="button"
          :disabled="connecting !== null"
          @click="connect(tv)"
        >
          <FontAwesomeIcon :icon="['fas', 'yt-tv']" />
          <span>
            {{ tv.name }}
            <small v-if="connecting === tv.name || tv.isGoogle">{{ connecting === tv.name ? $t('App.TV connecting') : $t('App.Through the phone') }}</small>
          </span>
        </button>
        <p
          v-if="isSearching || tvs.length === 0"
          role="status"
        >
          {{ isSearching ? $t('App.Searching TVs') : $t('App.No TVs') }}
        </p>
        <form @submit.prevent="link">
          <input
            v-model="code"
            type="text"
            inputmode="numeric"
            autocomplete="off"
            :placeholder="$t('App.TV code')"
            :aria-label="$t('App.TV code')"
          >
          <button
            class="castAction"
            type="submit"
            :disabled="digits.length < 8 || connecting !== null"
          >
            {{ connecting === 'code' ? $t('App.TV connecting') : $t('App.Connect TV') }}
          </button>
        </form>
        <p>{{ $t('App.TV code hint') }}</p>
      </template>
      <p
        v-if="error"
        class="castError"
        role="alert"
      >
        {{ error }}
      </p>
    </div>
  </FtPrompt>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import FtPrompt from '../renderer/components/FtPrompt/FtPrompt.vue'

import { ask } from './bridge'
import { cast, connectTv, disconnectTv, isCastOpen, setTvVolume, tvs } from './cast'

const { t } = useI18n()
const isSearching = ref(false)
/** Name of a TV in the list, or "code" @type {import('vue').Ref<string | null>} */
const connecting = ref(null)
const code = ref('')
const digits = computed(() => code.value.replaceAll(/\D/g, ''))
const error = ref('')

watch(isCastOpen, async (isOpen) => {
  error.value = code.value = ''
  if (!isOpen || cast.tv !== null || isSearching.value) { return }

  isSearching.value = true
  try {
    await ask('castFind')
  } catch (error) {
    console.error('The search for TVs failed', error)
  } finally {
    isSearching.value = false
  }
})

/** @param {{ id: string, name?: string, isGoogle?: boolean, is4k?: boolean }} tv */
async function connect({ id, name, isGoogle, is4k }) {
  error.value = ''
  connecting.value = name ?? 'code'
  try {
    await connectTv(id, is4k)
    isCastOpen.value = false
  } catch (reason) {
    console.error('The TV did not connect', reason)
    error.value = isGoogle ? t('App.TV with Google Cast does not answer') : t('App.TV does not answer')
  } finally {
    connecting.value = null
  }
}

async function link() {
  error.value = ''
  connecting.value = 'code'
  let id
  try {
    id = await ask('castLink', { code: digits.value })
  } catch (reason) {
    console.error('The code of the TV does not work', reason)
    error.value = t('App.TV code wrong')
    connecting.value = null
    return
  }
  await connect({ id })
}

function stop() {
  disconnectTv()
  isCastOpen.value = false
}
</script>
