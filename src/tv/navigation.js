/** The Back button. Takes the place of src/android/navigation.js */

import { computed, ref, shallowReactive } from 'vue'

import { focusIn } from './focus'

/** The music stops for a video, see src/android/music/player.js */
export const hasVideo = ref(false)
export const pageRoute = shallowReactive({ path: '', fullPath: '' })
export const isMusicPage = computed(() => pageRoute.path.startsWith('/music'))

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
  router.afterEach(({ path, fullPath }) => {
    Object.assign(pageRoute, { path, fullPath })
    hasVideo.value = /^\/(?:watch|shorts)/.test(path)
  })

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
