/** In seconds, for a swipe over the whole bar. A tap or the handle is for the long ways */
const SPAN = 120
/** Shorter movements are taps, as in the player */
const MOVED = 10
/** Half of the size that Android asks for a thing to touch */
const HANDLE = 24
/** The handle of the player's bar, see getValueFromPosition() in its range_element.js */
const HANDLE_WIDTH = 12

/**
 * @param {{ value: number, min: number, max: number }} bar in seconds
 * @param {number} part how much of the bar the finger went over, negative for back
 */
export function swipedTo({ value, min, max }, part) {
  return Math.min(Math.max(value + part * Math.min(max - min, SPAN), min), max)
}

/**
 * The handle goes exactly with the finger, and a tap jumps to its place: the player does both. A swipe that starts elsewhere
 * on the bar moves the video a little from where it is.
 * @param {HTMLElement} container of the player
 */
export function followBarSwipe(container) {
  /** @type {{ bar: HTMLInputElement, id: number, x: number, y: number, touch: Touch, from: { value: number, min: number, max: number } | null } | null} */
  let swipe = null

  /** @param {string} type @param {Touch} touch */
  const giveToPlayer = (type, touch) => swipe.bar.dispatchEvent(new TouchEvent(type, { changedTouches: [touch], cancelable: true }))

  /** @param {TouchEvent} event */
  const take = (event) => {
    event.preventDefault()
    event.stopPropagation()
  }

  container.addEventListener('touchstart', (event) => {
    const bar = event.target
    if (!event.isTrusted || !bar.matches('.shaka-seek-bar') || bar.disabled) { return }
    if (swipe) {
      // Another finger
      take(event)
      return
    }

    const [touch] = event.changedTouches
    const { left, width } = bar.getBoundingClientRect()
    const part = (bar.value - bar.min) / (bar.max - bar.min)
    const handle = left + HANDLE_WIDTH / 2 + part * (width - HANDLE_WIDTH)
    if (Math.abs(touch.clientX - handle) <= HANDLE) { return }

    take(event)
    swipe = { bar, id: touch.identifier, x: touch.clientX, y: touch.clientY, touch, from: null }
  }, { capture: true, passive: false })

  container.addEventListener('touchmove', (event) => {
    if (!event.isTrusted || !swipe) { return }
    take(event)
    const touch = [...event.changedTouches].find(({ identifier }) => identifier === swipe.id)
    if (!touch) { return }

    const { bar } = swipe
    if (!swipe.from) {
      if (Math.abs(touch.clientX - swipe.x) < MOVED) { return }
      swipe.from = { value: Number(bar.value), min: Number(bar.min), max: Number(bar.max) }
      swipe.x = touch.clientX
      giveToPlayer('touchstart', touch)
    }
    // Not as a touch: the player would round it to a chapter nearby
    bar.value = swipedTo(swipe.from, (touch.clientX - swipe.x) / bar.clientWidth)
    bar.dispatchEvent(new Event('input'))
  }, { capture: true, passive: false })

  /** @param {TouchEvent} event */
  const end = (event) => {
    if (!event.isTrusted || !swipe) { return }
    take(event)
    const touch = [...event.changedTouches].find(({ identifier }) => identifier === swipe.id)
    if (!touch) { return }

    if (swipe.from) {
      // The player ends the change here and keeps the value
      swipe.bar.dispatchEvent(new Event('blur'))
    } else if (event.type === 'touchend' && Math.abs(touch.clientY - swipe.y) < MOVED) {
      giveToPlayer('touchstart', swipe.touch)
      giveToPlayer('touchend', swipe.touch)
    }
    swipe = null
  }
  container.addEventListener('touchend', end, { capture: true, passive: false })
  container.addEventListener('touchcancel', end, { capture: true, passive: false })
}
