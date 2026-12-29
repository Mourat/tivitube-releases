<template>
  <div
    class="container"
    :class="{ fullscreen }"
  >
    <div
      v-if="!fullscreen"
      class="spinner"
    />
  </div>
</template>

<script setup>
import { onBeforeUnmount } from 'vue'

import { pageLoaders } from './page-loading'

const props = defineProps({
  /** A whole page loads: the red bar at the top shows it, not a ring in this place */
  fullscreen: {
    type: Boolean,
    default: false
  }
})

if (props.fullscreen) {
  pageLoaders.value++
  onBeforeUnmount(() => { pageLoaders.value-- })
}
</script>

<style scoped src="./FtLoader.css" />
