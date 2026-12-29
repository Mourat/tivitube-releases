<template>
  <div
    class="logoFull"
    role="img"
    :aria-label="packageDetails.displayName"
  />
</template>

<script setup>
import packageDetails from '../../../../package.json'
</script>

<style scoped src="./FtLogoFull.css" />
