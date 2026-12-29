<template>
  <div class="musicMessage">
    <p>{{ $t('App.Playlists need account') }}</p>
    <RouterLink
      class="headerButton filled"
      to="/sign-in"
      @click="$emit('leave')"
    >
      {{ $t('App.Sign in') }}
    </RouterLink>
  </div>
</template>

<script setup>
defineEmits(['leave'])
</script>
