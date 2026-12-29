<template>
  <div>
    <FtCard class="card">
      <FtLogoFull class="logo" />
      <p>{{ versionNumber }}</p>
      <div class="update">
        <button
          class="tonalButton"
          type="button"
          :disabled="isBusy"
          @click="newVersion ? install() : check()"
        >
          {{ newVersion ? t('App.Install update') : t('App.Check for updates') }}
        </button>
        <span role="status">{{ message }}</span>
      </div>
      <p>
        {{ t('About.Licensed under the {licenseLink}', { licenseLink: 'AGPL-3.0' }) }}
      </p>
      <h2>{{ t('App.Based on') }}</h2>
      <ul class="projects">
        <li
          v-for="[name, url, license] in PROJECTS"
          :key="name"
        >
          <a
            :href="url"
            lang="en"
          >{{ name }}</a>
          <span class="license">{{ license }}</span>
        </li>
      </ul>
    </FtCard>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'

import FtCard from '../../components/ft-card/ft-card.vue'
import FtLogoFull from '../../components/FtLogoFull/FtLogoFull.vue'

import packageDetails from '../../../../package.json'

const { t } = useI18n()

const versionNumber = `v${process.env.IS_ANDROID ? process.env.APP_VERSION : packageDetails.version}`

const isBusy = ref(false)
const newVersion = ref(null)
const message = ref('')

async function check() {
  isBusy.value = true
  message.value = t('App.Checking for updates')
  try {
    newVersion.value = await window.ftElectron.checkForUpdate()
    message.value = newVersion.value
      ? t('App.Update found', { version: newVersion.value })
      : t('App.No updates')
  } catch (error) {
    console.error(error)
    message.value = t('App.Update check failed')
  }
  isBusy.value = false
}

async function install() {
  isBusy.value = true
  await window.ftElectron.installUpdate()
  isBusy.value = false
}

/** @type {[string, string, string][]} */
const PROJECTS = [
  ['FreeTube', 'https://github.com/FreeTubeApp/FreeTube', 'AGPL-3.0'],
  ['SponsorBlock', 'https://sponsor.ajay.app', 'CC BY-NC-SA 4.0'],
  ['DeArrow', 'https://dearrow.ajay.app', 'CC BY-NC-SA 4.0'],
  ['vot.js', 'https://github.com/FOSWLY/vot.js', 'MIT']
]
</script>

<style scoped src="./About.css" />
