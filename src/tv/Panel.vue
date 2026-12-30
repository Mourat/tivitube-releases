<template>
  <aside
    class="panel"
    data-column
    data-trap
    @keydown="followArrow"
  >
    <h2 dir="auto">
      {{ title }}
    </h2>
    <slot>
      <Options
        :key="title"
        :options="options"
      />
    </slot>
  </aside>
</template>

<script setup>
import { onBeforeUnmount, onMounted } from 'vue'

import Options from './Options.vue'

import { closeWithBack } from './navigation'
import { focusIn } from './focus'

defineProps({
  title: {
    type: String,
    required: true
  },
  options: {
    type: Array,
    default: () => []
  }
})

const emit = defineEmits(['close'])

/** Gets the focus back */
let opener
let closed

/** Left goes back as the Back key does, right opens what has more. @param {KeyboardEvent} event */
function followArrow(event) {
  if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) { return }
  event.preventDefault()
  if (event.repeat) { return }
  if (event.key === 'ArrowLeft') { emit('close') } else if (event.target.ariaHasPopup) { event.target.click() }
}

onMounted(() => {
  opener = document.activeElement
  closed = closeWithBack(() => emit('close'))
})
onBeforeUnmount(() => {
  closed()
  // After the panel is gone
  setTimeout(() => { if (opener?.isConnected) { focusIn(opener) } })
})
</script>

<style scoped>
.panel {
  background: var(--panel, #0f0f0f);
  block-size: 100vh;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  inline-size: 66.6rem;
  inset: 0 0 auto auto;
  padding: 3.6rem 5.4rem 3.6rem 0;
  position: absolute;
  z-index: 3;
}

h2 {
  flex: none;
  font: 700 3.6rem/4.4rem Roboto, sans-serif;
  margin: 0 0 3.6rem;
  max-block-size: 8.8rem;
  overflow: hidden;
}
</style>
