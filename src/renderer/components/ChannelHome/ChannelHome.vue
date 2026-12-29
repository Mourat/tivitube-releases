<template>
  <div>
    <div
      v-for="(shelf, index) in filteredShelves"
      :key="index"
      class="shelfContainer"
    >
      <h2 class="shelfTitle">
        <RouterLink
          v-if="shelf.playlistId"
          :to="`/playlist/${shelf.playlistId}`"
          dir="auto"
        >
          {{ shelf.title }}
        </RouterLink>
        <bdi v-else>{{ shelf.title }}</bdi>
      </h2>
      <p
        v-if="shelf.subtitle"
        class="shelfSubtitle"
        dir="auto"
      >
        {{ shelf.subtitle }}
      </p>
      <FtElementList
        :class="{ shelfRow: !shelf.isCommunity }"
        :data="shelf.content"
        :use-channels-hidden-preference="false"
        :display="shelf.isCommunity ? 'list' : 'grid'"
        :render-all-items-lazily="index > 2"
      />
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import FtElementList from '../FtElementList/FtElementList.vue'
import store from '../../store/index'

const props = defineProps({
  shelves: {
    type: Array,
    default: () => []
  }
})

/** @type {import('vue').ComputedRef<bool>} */
const hideFeaturedChannels = computed(() => {
  return store.getters.getHideFeaturedChannels
})

const filteredShelves = computed(() => {
  let shelves = props.shelves
  if (hideFeaturedChannels.value) {
    shelves = shelves.filter(shelf => shelf.content[0].type !== 'channel')
  }

  return shelves.filter(shelf => shelf.content.length > 0)
})
</script>

<style scoped src="./ChannelHome.css" />
