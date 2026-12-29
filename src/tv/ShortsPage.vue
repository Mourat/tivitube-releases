<template>
  <div
    class="hint"
    data-column
  >
    <template v-if="hasFailed">
      {{ t('App.Shorts error') }}
      <button
        class="pill"
        type="button"
        @click="open"
      >
        {{ t('App.Retry') }}
      </button>
    </template>
  </div>
  <span
    v-if="!hasFailed"
    class="spinner"
  />
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import { findShort } from '../renderer/helpers/api/shorts-feed'

const { t } = useI18n()
const router = useRouter()
const hasFailed = ref(false)

onMounted(open)

/** To the first short of the feed */
async function open() {
  hasFailed.value = false
  try {
    const id = await findShort(undefined, 1)
    if (!id) { throw new Error('Shorts: the feed is empty') }
    // Not when the user has gone to another page meanwhile
    if (router.currentRoute.value.path === '/shorts') { await router.replace(`/shorts/${id}`) }
  } catch (error) {
    console.error(error)
    hasFailed.value = true
  }
}
</script>
