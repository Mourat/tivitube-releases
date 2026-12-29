<template>
  <FtSettingsSection :title="$t('App.Yandex voice-over')">
    <VoiceOverSettings />
  </FtSettingsSection>
</template>

<script setup>
import FtSettingsSection from '../FtSettingsSection/FtSettingsSection.vue'
import VoiceOverSettings from './VoiceOverSettings.vue'
</script>
