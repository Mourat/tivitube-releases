/**
 * On a phone a video lies above the page it was opened from, and can shrink into a corner of it.
 * So the page keeps its own route while the address belongs to the video.
 */

import { computed, ref, shallowReactive, shallowRef } from 'vue'
import router from '../renderer/router/index'

const isVideo = (route) => route.path.startsWith('/watch/')

/** The page below the video */
export const pageLocation = shallowRef(router.resolve('/home'))
/** The same for useRoute() */
export const pageRoute = shallowReactive({ ...pageLocation.value })
/** The video, also while it plays in the corner */
export const videoRoute = shallowReactive({ ...pageLocation.value })
export const hasVideo = ref(false)
export const isVideoOpen = computed(() => isVideo(router.currentRoute.value))
/** Music and videos are apart: neither shows its small player among the other */
export const isMusicPage = computed(() => pageRoute.path.startsWith('/music') && !isVideoOpen.value)

/** Place of the page in the history. The videos opened after it are above */
let pagePosition = -1

router.afterEach((to, from, failure) => {
  if (failure) { return }

  if (isVideo(to)) {
    Object.assign(videoRoute, to)
    hasVideo.value = true
    // A short would go on playing below the video. It comes back with its address
    if (pageRoute.path.startsWith('/shorts')) {
      pageLocation.value = router.resolve('/home')
      Object.assign(pageRoute, pageLocation.value)
    }
  } else if (to.path !== '/') {
    pagePosition = history.state?.position ?? 0
    pageLocation.value = to
    Object.assign(pageRoute, to)
    // A short has a sound of its own
    if (to.path.startsWith('/shorts')) { hasVideo.value = false }
  }
})

/** Back to the page, whatever number of videos was opened after it */
export function shrinkVideo() {
  const steps = (history.state?.position ?? 0) - pagePosition
  if (pagePosition >= 0 && steps > 0) { router.go(-steps) } else { router.replace(pageLocation.value.fullPath) }
}

/**
 * Another video in the place of the present one, which can also be in the corner
 * @param {import('vue-router').RouteLocationRaw} location
 */
export function changeVideo(location) {
  if (isVideoOpen.value) { router.replace(location) } else { Object.assign(videoRoute, router.resolve(location)) }
}

/** What the back button closes first: the last one that was opened */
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

/** Called by MainActivity.kt. False: nothing is left to close, and the app goes to the background */
window.tivitubeBack = () => {
  if (document.querySelector('.prompt:not(.leavingSheet)')) {
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  } else if (closers.length > 0) {
    closers.at(-1)()
  } else if (isVideoOpen.value) {
    // To WatchLayer.vue
    window.dispatchEvent(new Event('shrink-video'))
  } else if ((history.state?.position ?? 0) > 0) {
    router.back()
  } else {
    return false
  }

  return true
}
