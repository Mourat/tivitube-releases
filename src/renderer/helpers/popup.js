import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

/**
 * A menu under its button. It closes when the user clicks or moves the focus outside of it,
 * but not when the whole window loses the focus, because a menu may send the user to the browser for a code.
 * @param {import('vue').Ref<HTMLElement | null>} root holds the button and the menu
 */
export function usePopup(root) {
  const isOpen = ref(false)

  /** @param {Event} event */
  function closeFromOutside({ target }) {
    if (!root.value?.contains(target)) { isOpen.value = false }
  }

  // Capture: the player keeps some of these events for itself
  const events = ['pointerdown', 'focusin']
  onMounted(() => events.forEach(event => document.addEventListener(event, closeFromOutside, true)))
  onBeforeUnmount(() => events.forEach(event => document.removeEventListener(event, closeFromOutside, true)))

  if (process.env.IS_ANDROID) {
    const { closeWithBack } = require('../../android/navigation')
    let forgetBack
    watch(isOpen, (open) => {
      forgetBack?.()
      forgetBack = open ? closeWithBack(() => { isOpen.value = false }) : null
    })
    onBeforeUnmount(() => forgetBack?.())
  }

  return isOpen
}
