<template>
  <div
    class="hint"
    data-column
  >
    {{ t('App.Sign in for page') }}
    <button
      class="pill"
      type="button"
      @click="$router.push('/sign-in')"
    >
      {{ t('App.Sign in') }}
    </button>
  </div>
</template>

<script setup>
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
</script>
