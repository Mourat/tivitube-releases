<template>
  <div
    class="options"
    data-column
    :data-chosen="options.some(({ hasMore }) => hasMore) ? null : ''"
  >
    <button
      v-for="{ label, note, icon, isChosen, choose, hasMore } in options"
      :key="label"
      class="option"
      type="button"
      :aria-checked="isChosen ?? null"
      :aria-haspopup="hasMore || null"
      @focus="$event.target.scrollIntoView({ block: 'nearest' })"
      @click="choose"
    >
      <FontAwesomeIcon
        v-if="icon"
        :icon="['fas', icon]"
      />
      <span class="text">
        <span dir="auto">{{ label }}</span>
        <span
          v-if="note"
          class="note"
          dir="auto"
        >{{ note }}</span>
      </span>
      <FontAwesomeIcon
        v-if="isChosen || hasMore"
        :icon="['fas', isChosen ? 'check' : 'chevron-right']"
      />
    </button>
  </div>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'

defineProps({
  /** @type {import('vue').PropType<{ label: string, note?: string, icon?: string, isChosen?: boolean, hasMore?: boolean, choose: () => void }[]>} */
  options: {
    type: Array,
    required: true
  }
})
</script>

<style scoped>
.options {
  display: flex;
  flex-direction: column;
  gap: 1.2rem;
  overflow: hidden;
}

.option {
  align-items: center;
  background: var(--option, #272727) !important;
  border-radius: 1.6rem;
  box-sizing: border-box;
  display: flex;
  flex: none;
  font: 500 2.8rem/3.6rem Roboto, sans-serif;
  gap: 2.4rem;
  inline-size: 100%;
  min-block-size: 9.6rem;
  padding: 1.2rem 2.4rem !important;
}

.option:focus {
  background: #f1f1f1 !important;
  color: #0f0f0f !important;
}

.option svg {
  block-size: 3.6rem;
  flex: none;
  inline-size: 3.6rem;
}

.text {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-inline-size: 0;
  overflow-wrap: anywhere;
}

.note {
  font: 400 2.2rem/3rem Roboto, sans-serif;
  opacity: 0.7;
}
</style>
