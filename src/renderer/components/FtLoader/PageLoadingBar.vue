<template>
  <div
    class="pageLoadingBar"
    :class="{ loading: pageLoaders > 0 }"
    aria-hidden="true"
  />
</template>

<script setup>
import { pageLoaders } from './page-loading'
</script>

<style scoped src="./PageLoadingBar.css" />
