<template>
  <img
    v-if="url"
    class="channelAvatar"
    :src="url"
    alt=""
    loading="lazy"
  >
  <span
    v-else
    class="channelAvatar"
  />
</template>

<script setup>
import { computed } from 'vue'

import { getChannelAvatar } from '../../helpers/channel-avatars'

const props = defineProps({
  channelId: {
    type: String,
    default: null
  }
})

const url = computed(() => props.channelId?.startsWith('UC') ? getChannelAvatar(props.channelId).value : '')
</script>

<style scoped>
.channelAvatar {
  background-color: var(--tonal-color);
  block-size: 36px;
  border-radius: 50%;
  display: block;
  flex: none;
  inline-size: 36px;
}
</style>
