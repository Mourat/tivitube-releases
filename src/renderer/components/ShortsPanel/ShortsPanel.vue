<template>
  <section
    ref="panel"
    class="shortsPanel"
    :aria-label="title"
    @keydown.esc="emit('close')"
  >
    <header class="header">
      <h2
        class="title"
        dir="auto"
      >
        {{ title }}
        <span
          v-if="count"
          class="count"
        >{{ count }}</span>
      </h2>
      <!-- CommentSection puts its sorting here -->
      <div class="headerActions">
        <button
          class="close"
          type="button"
          :title="$t('Close')"
          :aria-label="$t('Close')"
          @click="emit('close')"
        >
          <FontAwesomeIcon :icon="['fas', 'xmark']" />
        </button>
      </div>
    </header>
    <div class="body">
      <slot />
    </div>
  </section>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { onBeforeUnmount, onMounted, useTemplateRef } from 'vue'

defineProps({
  title: {
    type: String,
    required: true
  },
  count: {
    type: String,
    default: ''
  }
})

const emit = defineEmits(['close'])

const panel = useTemplateRef('panel')

if (process.env.IS_ANDROID) {
  let forgetBack
  onMounted(async () => {
    const { closeWithBack } = await import(/* webpackMode: "eager" */ '../../../android/navigation')
    const { followDrag } = await import(/* webpackMode: "eager" */ '../../../android/drag')
    if (!panel.value) { return }

    forgetBack = closeWithBack(() => emit('close'))
    followDrag(panel.value, {
      canStart: (direction, target) => direction === 1 && !target.closest('.body')?.scrollTop,
      onMove: (distance) => { panel.value.style.transform = `translateY(${Math.max(distance, 0)}px)` },
      onEnd: (distance, speed) => {
        if (distance > 120 || speed > 0.5) {
          emit('close')
        } else {
          panel.value.animate({ transform: [panel.value.style.transform, 'none'] }, 150)
          panel.value.style.transform = ''
        }
      }
    })
  })
  onBeforeUnmount(() => forgetBack?.())
}
</script>

<style scoped src="./ShortsPanel.css" />
