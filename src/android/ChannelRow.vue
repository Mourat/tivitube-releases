<template>
  <nav
    v-if="channels.length > 0"
    class="channelRow"
    :aria-label="$t('App.Subscriptions')"
  >
    <RouterLink
      v-for="{ id, name, thumbnail } in channels"
      :key="id"
      class="channelCell"
      :to="`/channel/${id}`"
    >
      <img
        :src="thumbnail"
        loading="lazy"
        alt=""
      >
      <span dir="auto">{{ name }}</span>
    </RouterLink>
  </nav>
</template>

<script setup>
import { computed } from 'vue'
import store from '../renderer/store/index'

const channels = computed(() => store.getters.getAccountChannels)
</script>

<style scoped>
.channelRow {
  display: flex;
  overflow-x: auto;
  padding-inline: 4px;
  scrollbar-width: none;
}

.channelCell {
  align-items: center;
  block-size: 100px;
  box-sizing: border-box;
  color: var(--secondary-text-color);
  display: flex;
  flex: none;
  flex-direction: column;
  font-size: 12px;
  gap: 6px;
  inline-size: 72px;
  padding-block-start: 10px;
  text-decoration: none;
}

.channelCell img {
  block-size: 56px;
  border-radius: 50%;
  inline-size: 56px;
}

.channelCell span {
  inline-size: 64px;
  overflow: hidden;
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
