<template>
  <FtLoader
    v-if="!hasFailed"
    fullscreen
  />
  <p
    v-else
    class="message"
  >
    {{ $t('App.Shorts error') }}
  </p>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'

import FtLoader from '../../components/FtLoader/FtLoader.vue'

import { findShort } from '../../helpers/api/shorts-feed'

const router = useRouter()
const hasFailed = ref(false)

onMounted(async () => {
  try {
    const id = await findShort(undefined, 1)
    if (!id) { throw new Error('Shorts: the feed is empty') }
    // Not when the user has gone to another page meanwhile
    if (router.currentRoute.value.path === '/shorts') { await router.replace(`/shorts/${id}`) }
  } catch (error) {
    console.error(error)
    hasFailed.value = true
  }
})
</script>

<style scoped>
.message {
  text-align: center;
}
</style>
