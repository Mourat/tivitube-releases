<template>
  <button
    class="pill"
    type="button"
    @click="change"
  >
    <slot :is-subscribed="isSubscribed" />
    {{ isSubscribed ? t('App.TV.Subscribed') : t('App.TV.Subscribe') }}
  </button>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import store from '../renderer/store/index'
import { showToast } from '../renderer/helpers/utils'

const props = defineProps({
  /** @type {import('vue').PropType<{ id: string, name: string, thumbnail: string }>} */
  channel: {
    type: Object,
    required: true
  }
})

const { t } = useI18n()
const isSubscribed = computed(() => store.getters.getAccountChannels.some(({ id }) => id === props.channel.id))

async function change() {
  if (!store.getters.getSignedIn) {
    showToast(t('App.Sign in for page'))
    return
  }
  try {
    await store.dispatch('updateAccountSubscription', { channel: props.channel, subscribed: !isSubscribed.value })
  } catch (error) {
    console.error(error)
    showToast(t('App.Account error'))
  }
}
</script>
