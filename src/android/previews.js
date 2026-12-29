/** On a phone there is no mouse: the preview belongs to the first whole picture on the screen after the list has stopped */

import { watch } from 'vue'

import { listen } from './bridge'
import { isMusicShown } from './music/player'
import { hasVideo, pageRoute } from './navigation'

/** Each preview is a request to YouTube, so a list that only pauses for a moment starts none */
const WAIT = 1000

/** @type {Map<HTMLElement, { canOpen: () => boolean, setOpen: (isOpen: boolean) => void }>} */
const pictures = new Map()
/** @type {HTMLElement | null} */
let current = null
let isAppShown = true
let timer

function change(picture) {
  if (picture === current) { return }
  pictures.get(current)?.setOpen(false)
  current = picture
  pictures.get(current)?.setOpen(true)
}

/** Between the header and the bottom bar, only pictures as wide as the screen */
function isOnScreen(picture, part) {
  const { top, height, width } = picture.getBoundingClientRect()
  const hidden = height * (1 - part)
  return width > innerWidth * 0.6 && top + hidden >= 56 && top + height - hidden <= innerHeight - 48
}

function choose() {
  // hasMusic: MusicPlayer.vue
  if (hasVideo.value || isMusicShown.value || !isAppShown || navigator.connection?.saveData) { return }
  const onScreen = [...pictures.keys()].filter(picture => pictures.get(picture).canOpen() && isOnScreen(picture, 1))
  onScreen.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
  // In a short window no picture may be whole: the current one goes on
  if (onScreen.length > 0) { change(onScreen[0]) }
}

function update() {
  if (current && (hasVideo.value || !isAppShown || !isOnScreen(current, 0.5))) { change(null) }
  clearTimeout(timer)
  timer = setTimeout(choose, WAIT)
}

/**
 * @param {HTMLElement} picture
 * @param {{ canOpen: () => boolean, setOpen: (isOpen: boolean) => void }} card
 * @returns {() => void} to call when the picture goes away
 */
export function registerPreview(picture, card) {
  pictures.set(picture, card)
  update()
  return () => {
    if (current === picture) { current = null }
    pictures.delete(picture)
  }
}

document.addEventListener('scroll', update, { capture: true, passive: true })
listen('shown', (isShown) => {
  isAppShown = isShown
  update()
})
watch([hasVideo, () => pageRoute.fullPath], update, { flush: 'post' })
