<template>
  <button
    class="btn ripple"
    :data-settings-search-label="label"
    :style="{
      color: isMain ? 'var(--bg-color)' : textColor,
      backgroundColor: isMain ? 'var(--primary-text-color)' : backgroundColor
    }"
    @click="click"
  >
    <slot>
      <FontAwesomeIcon
        v-if="icon"
        :icon="icon"
      />
      {{ label }}
    </slot>
  </button>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { computed } from 'vue'

const props = defineProps({
  label: {
    type: String,
    default: ''
  },
  textColor: {
    type: String,
    default: 'var(--primary-text-color)'
  },
  backgroundColor: {
    type: String,
    default: 'var(--tonal-color)'
  },
  icon: {
    type: Array,
    default: null
  }
})

const emit = defineEmits(['click'])

/** The main button is black or white on youtube.com, not red */
const isMain = computed(() => props.backgroundColor === 'var(--primary-color)')

function click() {
  emit('click')
}
</script>

<style scoped src="./FtButton.css" />
