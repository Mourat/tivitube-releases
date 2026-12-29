<template>
  <div
    v-if="isShown"
    ref="layer"
    class="watchLayer"
    :class="{ mini: !isVideoOpen, flying: isFlying, atTop: isAtTop, atStart: isAtStart, away: isMusicPage }"
  >
    <Watch ref="watch" />
    <div
      v-if="!isVideoOpen"
      class="miniControls"
    >
      <button
        class="miniOpen"
        type="button"
        :aria-label="$t('App.Open video')"
        @click="router.push(videoRoute.fullPath)"
      />
      <button
        class="miniPlay"
        type="button"
        :aria-label="isSmallPaused ? $t('App.Play') : $t('App.Pause')"
        @click="togglePlay"
      >
        <FontAwesomeIcon :icon="['fas', isSmallPaused ? 'play' : 'pause']" />
      </button>
      <button
        class="miniClose"
        type="button"
        :aria-label="$t('Close')"
        @click="hasVideo = false"
      >
        <FontAwesomeIcon :icon="['fas', 'xmark']" />
      </button>
      <div
        class="miniProgress"
        :style="{ inlineSize: `${smallProgress * 100}%` }"
      />
    </div>
  </div>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, useTemplateRef, watch as watchChange } from 'vue'
import { routeLocationKey, useRouter } from 'vue-router'

import Watch from '../renderer/views/Watch/Watch.vue'

import store from '../renderer/store/index'
import { send } from './bridge'
import { cast, togglePlayOnTv } from './cast'
import { followDrag } from './drag'
import { setSmallWindow } from './media'
import { hasVideo, isMusicPage, isVideoOpen, shrinkVideo, videoRoute } from './navigation'

watchChange(() => store.getters.getSmallWindow, setSmallWindow, { immediate: true })

provide(routeLocationKey, videoRoute)
const router = useRouter()

const layer = useTemplateRef('layer')
const watch = useTemplateRef('watch')
const isPaused = ref(false)
const progress = ref(0)
const isSmallPaused = computed(() => cast.tv === null ? isPaused.value : !cast.playing)
const smallProgress = computed(() => cast.tv === null ? progress.value : cast.duration > 0 ? cast.position / cast.duration : 0)

/** The player needs time to stop before the page of the video goes */
const isShown = ref(hasVideo.value)
watchChange(hasVideo, async (isWanted) => {
  if (isWanted) {
    isShown.value = true
    return
  }

  await watch.value?.leave()
  isShown.value = false
  await nextTick()
  isShown.value = hasVideo.value
})

const getVideo = () => layer.value?.querySelector('video.player')

function togglePlay() {
  if (cast.tv !== null) {
    togglePlayOnTv()
    return
  }
  const video = getVideo()
  if (video?.paused) { video.play() } else { video?.pause() }
}

// Nobody could stop a video that is not seen
watchChange(isMusicPage, (isAway) => { if (isAway) { getVideo()?.pause() } })

const FLIGHT = 250
/** The part of the way where the page of the video fades. Measured in the YouTube app */
const PAGE_GONE = 0.2
/** Then the picture is in the corner, and the page below comes out of the plain background */
const REVEAL = 180

/** The corner of the small video. It opens from there, and comes back to the one at the bottom */
const isAtTop = ref(false)
const isAtStart = ref(false)

const isRightToLeft = () => document.body.dir === 'rtl'

/** @param {string} name of a length in phone.css */
const lengthOf = (name) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0

/** The same as .watchLayer.mini */
function getCorner() {
  const width = 192
  const height = 108
  return {
    left: isRightToLeft() ? 8 + lengthOf('--inset-right') : innerWidth - 8 - lengthOf('--inset-right') - width,
    top: innerHeight - lengthOf('--mini-space') - lengthOf('--nav-size') - lengthOf('--inset-bottom') - height,
    width,
    height
  }
}

/** The way of the picture between its place on the page and the corner. Null: nothing moves */
let flight = null
const isFlying = ref(false)

/** @param {{ left: number, top: number, width: number, height: number }} corner */
function startFlight(corner) {
  const element = layer.value
  const area = element?.querySelector('.videoArea')
  if (!area) { return null }

  const { left, top, width, height, bottom } = area.getBoundingClientRect()
  element.style.setProperty('--content-top', `${bottom}px`)
  const scale = Math.min(corner.width / width, corner.height / height)
  const x = corner.left + (corner.width - width * scale) / 2 - left
  const y = corner.top + (corner.height - height * scale) / 2 - top
  const parts = [
    [area, [
      { transform: 'none', borderRadius: '0px' },
      { borderRadius: '8px', offset: 0.05 },
      { transform: `translate(${x}px, ${y}px) scale(${scale})`, borderRadius: `${8 / scale}px` }
    ]],
    [element, [{ opacity: 1 }, { opacity: 0, offset: 0.05 }, { opacity: 0 }], '::before'],
    // The page below the picture leaves as a block of its own, with its background. What was scrolled under the picture stays hidden
    ...[[element, '::after'], ...[...element.querySelectorAll('.infoArea, .sidebarArea')].map(part => [part])].flatMap(([part, pseudo]) => {
      const hidden = pseudo ? 0 : Math.max(0, bottom - part.getBoundingClientRect().top)
      return [
        [part, [{ opacity: 1 }, { opacity: 0, offset: PAGE_GONE }, { opacity: 0 }], pseudo],
        [part, { transform: ['none', `translateY(${y}px)`], clipPath: Array(2).fill(`inset(${hidden}px 0 0)`) }, pseudo]
      ]
    }),
    ...[...element.querySelectorAll('.shaka-controls-container, .castControls')].map(part => [part, [{ opacity: 0, offset: 0.05 }, { opacity: 0 }]])
  ]
  const animations = parts.map(([part, frames, pseudoElement]) => {
    const animation = part.animate(frames, { duration: FLIGHT, fill: 'both', pseudoElement })
    animation.pause()
    return animation
  })
  const reveal = element.animate(
    { backgroundColor: ['var(--scrim-color)', 'transparent'] },
    { duration: REVEAL, fill: 'both' }
  )
  reveal.pause()
  let progress = 0
  const moveTo = (value) => {
    progress = Math.min(Math.max(value, 0), 1)
    animations.forEach(animation => { animation.currentTime = progress * FLIGHT })
  }

  const fly = async (end) => {
    // play() would begin again from the other side
    if (progress === end) { return }
    progress = end
    animations.forEach(animation => {
      animation.playbackRate = end === 1 ? 1 : -1
      animation.play()
    })
    await animations[0].finished
  }

  isFlying.value = true
  return {
    /** In pixels of the finger: the picture stays below it */
    moveBy: (distance) => moveTo(distance / y),
    /** From the corner to the page */
    open: async () => {
      moveTo(1)
      reveal.currentTime = REVEAL
      reveal.reverse()
      await fly(0)
    },
    /** @param {0 | 1} end 1 is the corner */
    finish: async (end) => {
      await fly(end)
      if (end === 1) {
        reveal.play()
        await reveal.finished
      }
    },
    cancel: () => {
      [...animations, reveal].forEach(animation => animation.cancel())
      flight = null
      isFlying.value = false
    }
  }
}

const hasNoMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** @param {0 | 1 | 'open'} end */
async function finishFlight(end) {
  const current = flight
  try {
    await (end === 'open' ? current.open() : current.finish(end))
  } catch {
    // Cancelled: the address has changed on the way
    return
  }
  // In the corner it waits for the new address: the way back through the history takes a moment
  if (end === 1) { shrinkVideo() } else { current.cancel() }
}

/** The place of the picture before the video changes its size */
let oldPlace = null
watchChange(isVideoOpen, () => {
  oldPlace = layer.value?.querySelector('.videoArea')?.getBoundingClientRect()
}, { flush: 'sync' })

watchChange(isVideoOpen, (isOpen) => {
  flight?.cancel()
  if (!layer.value) { return }
  layer.value.scrollTop = 0
  if (!oldPlace?.width || hasNoMotion()) { return }

  if (isOpen) {
    flight = startFlight(oldPlace)
    isAtTop.value = isAtStart.value = false
    if (flight) { finishFlight('open') }
    return
  }

  // Another page was opened from the page of the video. After a flight both places are the same
  const place = layer.value.getBoundingClientRect()
  const scale = oldPlace.width / place.width
  if (Math.abs(oldPlace.top - place.top) < place.height) { return }
  layer.value.animate(
    { transform: [`translate(${oldPlace.left - place.left}px, ${oldPlace.top - place.top}px) scale(${scale})`, 'none'] },
    { duration: FLIGHT, easing: 'cubic-bezier(0.2, 0, 0, 1)' }
  )
}, { flush: 'post' })

/** Only an open video turns with the phone, and then it takes the whole screen */
watchChange(
  () => isVideoOpen.value && store.getters.getEnterFullscreenOnDisplayRotate,
  (on) => send('turn', { on }),
  { immediate: true }
)

/**
 * The small video goes to the corner that it was thrown to
 * @param {{ x: number, y: number }} speed
 */
async function dropSmallVideo(speed) {
  const element = layer.value
  const from = element.getBoundingClientRect()
  isAtTop.value = from.top + from.height / 2 + speed.y * 150 < innerHeight / 2
  isAtStart.value = (from.left + from.width / 2 + speed.x * 150 < innerWidth / 2) !== isRightToLeft()
  await nextTick()
  element.style.transform = ''
  if (hasNoMotion()) { return }

  const to = element.getBoundingClientRect()
  element.animate(
    { transform: [`translate(${from.left - to.left}px, ${from.top - to.top}px)`, 'none'] },
    { duration: FLIGHT, easing: 'cubic-bezier(0.2, 0, 0, 1)' }
  )
}

/** Pulled down by its picture, the video goes into the corner. There it can be moved to another one */
watchChange(layer, (element) => {
  if (!element) { return }

  followDrag(element, {
    isFree: () => !isVideoOpen.value,
    canStart: (direction, target) => {
      if (!isVideoOpen.value) { return true }
      return direction === 1 && !flight && !document.fullscreenElement && target.closest('.videoArea') !== null &&
        target.closest('.castSeek, .shaka-seek-bar-container, .shaka-overflow-menu, .shaka-settings-menu') === null
    },
    onMove: (distance, across) => {
      if (!isVideoOpen.value) {
        element.style.transform = `translate(${across}px, ${distance}px)`
        return
      }
      flight ??= startFlight(getCorner())
      flight?.moveBy(distance)
    },
    onEnd: (distance, speed, speedAcross) => {
      if (!isVideoOpen.value) {
        dropSmallVideo({ x: speedAcross, y: speed })
      } else if (flight) {
        finishFlight(distance > 60 || speed > 0.3 ? 1 : 0)
      }
    }
  })
})

// Media events do not bubble
const events = {
  play: () => { isPaused.value = false },
  pause: () => { isPaused.value = true },
  timeupdate: ({ target }) => { progress.value = target.duration > 0 ? target.currentTime / target.duration : 0 }
}
/** @param {Event} event */
function handleMedia(event) {
  if (layer.value?.contains(event.target)) { events[event.type](event) }
}

function handleArrow() {
  if (document.fullscreenElement) {
    document.exitFullscreen()
  } else if (!flight) {
    flight = hasNoMotion() ? null : startFlight(getCorner())
    if (flight) { finishFlight(1) } else { shrinkVideo() }
  }
}

onMounted(() => {
  Object.keys(events).forEach(name => document.addEventListener(name, handleMedia, true))
  window.addEventListener('shrink-video', handleArrow)
})
onBeforeUnmount(() => {
  Object.keys(events).forEach(name => document.removeEventListener(name, handleMedia, true))
  window.removeEventListener('shrink-video', handleArrow)
})
</script>
