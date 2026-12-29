<template>
  <SignInHint v-if="!store.getters.getSignedIn" />
  <div
    v-else
    class="split"
    data-row
  >
    <h1 class="pageTitle">
      {{ t('App.Subscriptions') }}
    </h1>
    <div
      class="list"
      data-column
      data-chosen
    >
      <button
        v-for="{ id, name, thumbnail } in channels"
        :key="id"
        class="listButton"
        type="button"
        :aria-current="id === chosen ? 'page' : null"
        @focus="$event.target.scrollIntoView({ block: 'nearest' })"
        @click="chosen = id"
      >
        <img
          v-if="thumbnail"
          :src="thumbnail"
          alt=""
        >
        <span dir="auto">{{ name }}</span>
      </button>
    </div>
    <div class="side">
      <Feed
        :id="chosen"
        :key="chosen"
      />
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import Feed from './Feed.vue'
import SignInHint from './SignInHint.vue'

import store from '../renderer/store/index'
import { TV_PAGES } from '../renderer/helpers/api/account'

const { t } = useI18n()
const chosen = ref(TV_PAGES.SUBSCRIPTIONS)
const channels = computed(() => [{ id: TV_PAGES.SUBSCRIPTIONS, name: t('App.All') }, ...store.getters.getAccountChannels])
</script>

<style src="./split.css" />
