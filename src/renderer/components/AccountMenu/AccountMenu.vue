<template>
  <div
    ref="root"
    class="accountMenu"
    @focusout="handleFocusOut"
    @keydown.esc="isOpen = false"
  >
    <RouterLink
      v-if="!account.signedIn"
      class="outlinedButton"
      to="/sign-in"
    >
      <FontAwesomeIcon
        class="buttonIcon"
        :icon="['fas', 'yt-person-circle']"
      />
      {{ $t('App.Sign in') }}
    </RouterLink>
    <button
      v-else
      class="avatarButton"
      type="button"
      :aria-label="account.name"
      :title="account.name"
      :aria-expanded="isOpen"
      @click="isOpen = !isOpen"
    >
      <img
        v-if="account.photo"
        class="avatar"
        :src="account.photo"
        alt=""
      >
      <FontAwesomeIcon
        v-else
        class="avatar"
        :icon="['fas', 'yt-person-circle']"
      />
    </button>
    <div
      v-if="isOpen"
      class="menu"
      tabindex="-1"
    >
      <div class="owner">
        <img
          v-if="account.photo"
          class="photo"
          :src="account.photo"
          alt=""
        >
        <span dir="auto">{{ account.name }}</span>
      </div>
      <hr>
      <RouterLink
        class="menuItem"
        to="/library"
        @click="isOpen = false"
      >
        <FontAwesomeIcon :icon="['fas', 'yt-person-circle']" />
        {{ $t('App.Library') }}
      </RouterLink>
      <RouterLink
        class="menuItem"
        to="/settings"
        @click="isOpen = false"
      >
        <FontAwesomeIcon :icon="['fas', 'yt-gear']" />
        {{ $t('App.Settings') }}
      </RouterLink>
      <button
        class="menuItem"
        type="button"
        @click="signOut"
      >
        <FontAwesomeIcon :icon="['fas', 'arrow-right']" />
        {{ $t('App.Sign out') }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { computed, ref, useTemplateRef } from 'vue'

import store from '../../store/index'

const account = computed(() => store.getters.getAccount)
const isOpen = ref(false)
const root = useTemplateRef('root')

/** @param {FocusEvent} event */
function handleFocusOut({ relatedTarget }) {
  if (!root.value.contains(relatedTarget)) { isOpen.value = false }
}

function signOut() {
  isOpen.value = false
  window.ftElectron.signOut()
}
</script>

<style scoped src="./AccountMenu.css" />
