<template>
  <img
    v-for="picture in pictures"
    :key="picture.id"
    class="shortPicture"
    :style="{ '--place': picture.place }"
    :src="getShortPicture(picture.id)"
    alt=""
    @load="replaceGreyPicture"
  >
  <div
    ref="buttons"
    class="shortsNavigation"
  >
    <button
      class="tonalButton"
      type="button"
      :title="$t('App.Previous short')"
      :aria-label="$t('App.Previous short')"
      @click="move(-1)"
    >
      <FontAwesomeIcon :icon="['fas', 'arrow-up']" />
    </button>
    <button
      class="tonalButton"
      type="button"
      :title="$t('App.Next short')"
      :aria-label="$t('App.Next short')"
      @click="move(1)"
    >
      <FontAwesomeIcon :icon="['fas', 'arrow-down']" />
    </button>
  </div>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import { connectToShort, getPreloadedShort, getShortPicture, isOpenedByUser, replaceGreyPicture, setShortChannel } from '../../helpers/api/shorts'
import { findShort } from '../../helpers/api/shorts-feed'
import { showToast } from '../../helpers/utils'
import store from '../../store/index'

/** Parts of the page with a list of their own: the wheel and the arrows belong to them */
const OWN_SCROLL = '.shortsPanel, .iconDropdown, .videoDownload .menu, .voiceOver .menu, .sideNav, .navDrawer, [role=dialog]'

const props = defineProps({
  id: {
    type: String,
    required: true
  },
  /** Empty while the short loads */
  channelId: {
    type: String,
    required: true
  },
  /** There is a message in the place of the video */
  hasMessage: {
    type: Boolean,
    required: true
  }
})

const emit = defineEmits(['preload'])

const { t } = useI18n()
const router = useRouter()

const buttons = useTemplateRef('buttons')

/** The picture in the place of the video until the video has a picture of its own */
const cover = ref(props.id)
const previous = ref(null)
/** Its top is visible below the video */
const next = ref(null)

const pictures = computed(() => [
  { id: previous.value, place: -1 },
  { id: props.hasMessage ? null : cover.value, place: 0 },
  { id: next.value, place: 1 }
].filter(({ id }) => id))

watch(() => props.id, async (id) => {
  cover.value = id
  previous.value = next.value = null

  try {
    const nextId = await findShort(id, 1)
    if (id === props.id) {
      next.value = nextId
      preloadNext()
    }
  } catch (error) {
    console.error(error)
  }
}, { immediate: true })

function removeCover() {
  // The old video can get its first frame after the user has turned to the next short
  if (cover.value !== props.id) { return }
  cover.value = null
  preloadNext()
}

/** Not before the current short plays, so that it does not slow it down */
async function preloadNext() {
  const id = next.value
  if (!id || cover.value) { return }
  emit('preload', id)

  try {
    // Now its channel is known, and it can be a hidden one
    await getPreloadedShort(id)
    const nextId = await findShort(props.id, 1)
    if (next.value !== id || nextId === id || isMoving) { return }
    next.value = nextId
    preloadNext()
  } catch (error) {
    console.error(error)
  }
}

const MOVING_PARTS = '.shortPicture, .videoArea, .profileRow, .titleBlock, .videoOptions'

/** From one short to the next */
function getDistance() {
  const layout = buttons.value.parentElement
  return layout.querySelector('.shortPicture, .videoArea').offsetHeight + parseFloat(getComputedStyle(layout).getPropertyValue('--short-gap'))
}

/**
 * The page goes up or down by one short, or back to its place
 * @param {1 | -1 | 0} step
 * @param {number} from how far a finger has moved it
 */
async function slide(step, from = 0) {
  const layout = buttons.value.parentElement
  const distance = getDistance()
  const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 400

  const animations = Array.from(
    layout.querySelectorAll(MOVING_PARTS),
    element => {
      element.style.translate = ''
      return element.animate(
        { translate: [`0 ${from}px`, `0 ${-step * distance}px`] },
        from ? { duration: duration / 2, easing: 'ease-out', fill: 'forwards' } : { duration, easing: 'ease-in-out', fill: 'forwards' }
      )
    }
  )
  await Promise.all(animations.map(animation => animation.finished))

  return animations
}

let isMoving = false

/**
 * @param {1 | -1} step
 * @param {number} [from] how far a finger has moved the page
 * @returns {Promise<boolean>} false: there is no other short
 */
async function move(step, from) {
  if (isMoving) { return true }
  isMoving = true

  try {
    const id = await findShort(props.id, step)
    if (!id) {
      await slideBack(from)
      return false
    }

    connectToShort(id).catch(console.error)
    const place = step === 1 ? next : previous
    place.value = id
    await nextTick()
    const animations = await slide(step, from)

    // The new picture hides the old video until the new one can play
    previous.value = next.value = null
    cover.value = id
    await nextTick()
    animations
      .filter(({ effect }) => effect.target.matches('.shortPicture, .videoArea'))
      .forEach(animation => animation.cancel())

    await router.replace(`/shorts/${id}`)
    return true
  } catch (error) {
    console.error(error)
    showToast(t('App.Shorts error'))
    return false
  } finally {
    // One turn of a wheel or a touchpad gives many events
    setTimeout(() => {
      isMoving = false
      passHiddenChannel()
    }, 300)
  }
}

/** Only one try for each short: without an answer from YouTube it would ask again and again */
let passed

/** The channel of a short that was not ready is known only here */
function passHiddenChannel() {
  if (isMoving || !buttons.value || passed === props.id || isOpenedByUser(props.id)) { return }
  if (!store.getters.getChannelsHiddenIdSet.has(props.channelId)) { return }
  passed = props.id
  move(1)
}

watch([() => props.id, () => props.channelId], ([id, channelId]) => {
  if (!channelId) { return }
  setShortChannel(id, channelId)
  passHiddenChannel()
})

defineExpose({ showNext: () => move(1) })

/** @param {number} [from] */
async function slideBack(from) {
  if (!from) { return }
  (await slide(0, from)).forEach(animation => animation.cancel())
}

if (process.env.IS_ANDROID) {
  const { followDrag } = require('../../../android/drag')

  onMounted(() => followDrag(buttons.value.parentElement, {
    canStart: (direction, target) => {
      if (isMoving || target.closest(`${OWN_SCROLL}, .shaka-seek-bar-container, .shaka-overflow-menu, .shaka-settings-menu`)) { return false }

      // The next one is known already, the previous only now
      if (direction === 1) {
        findShort(props.id, -1).then((id) => { if (!isMoving) { previous.value = id } }).catch(console.error)
      }
      return true
    },
    onMove: (distance) => {
      buttons.value.parentElement.querySelectorAll(MOVING_PARTS).forEach((element) => { element.style.translate = `0 ${distance}px` })
    },
    onEnd: (distance, speed) => {
      const isFar = Math.abs(distance) > getDistance() / 4 || (Math.abs(speed) > 0.3 && speed * distance > 0)
      if (isFar) { move(distance < 0 ? 1 : -1, distance) } else { slideBack(distance) }
    }
  }))
}

/** @param {WheelEvent} event */
function handleWheel(event) {
  if (event.ctrlKey || Math.abs(event.deltaY) < 10 || event.target.closest(OWN_SCROLL)) { return }

  event.preventDefault()
  event.stopPropagation()
  move(event.deltaY > 0 ? 1 : -1)
}

/** @param {KeyboardEvent} event */
function handleKey(event) {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
  if (!step || event.target.closest(`input, textarea, .shaka-overflow-menu, .shaka-settings-menu, ${OWN_SCROLL}`)) { return }

  // The player would change the volume
  event.preventDefault()
  event.stopPropagation()
  move(step)
}

onMounted(() => {
  // Media events do not bubble
  buttons.value.parentElement.addEventListener('loadeddata', removeCover, { capture: true })
  window.addEventListener('wheel', handleWheel, { capture: true, passive: false })
  window.addEventListener('keydown', handleKey, { capture: true })
})

onBeforeUnmount(() => {
  window.removeEventListener('wheel', handleWheel, { capture: true })
  window.removeEventListener('keydown', handleKey, { capture: true })
})
</script>

<style scoped src="./ShortsNavigation.css" />
