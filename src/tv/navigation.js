/** The Back button. Takes the place of src/android/navigation.js */

import { ref, shallowReactive } from 'vue'

import { focusIn } from './focus'

// The lists of the phone start no previews and no music while a video is open. On a TV they never do
export const hasVideo = ref(true)
export const pageRoute = shallowReactive({ path: '', fullPath: '' })

/** What the button closes first: the last one that was opened */
const closers = []

/**
 * @param {() => void} close
 * @returns {() => void} to call when it is closed
 */
export function closeWithBack(close) {
  closers.push(close)
  return () => {
    const index = closers.indexOf(close)
    if (index >= 0) { closers.splice(index, 1) }
  }
}

/**
 * The pages use closeWithBack(), so the router with all the pages comes from App.vue
 * @param {import('vue-router').Router} router
 */
export function followBack(router) {
  /** Called by MainActivity.kt. False: nothing is left to close, and the app goes to the background */
  window.tivitubeBack = () => {
    const { meta } = router.currentRoute.value
    const drawer = document.querySelector('.drawer')

    if (closers.length > 0) {
      closers.at(-1)()
    } else if (!meta.isRoot && history.state?.position > 0) {
      router.back()
    } else if (!meta.isRoot) {
      // Opened with a link
      router.replace('/home')
    } else if (!drawer.contains(document.activeElement)) {
      focusIn(drawer)
    } else {
      return false
    }

    return true
  }
}
