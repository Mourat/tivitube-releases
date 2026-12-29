/** Android's own time for a double tap, and the longer one for the taps after it */
const SECOND = 300
const NEXT = 650
/** Longer movements are no taps, as in the player */
const MOVED = 10

/**
 * Counts the taps at one side of the video.
 * @returns {(side: 1 | -1, time: number) => number} how many steps the taps ask for until now, 0 for a single tap
 */
export function countTaps() {
  let last = { side: 0, time: -Infinity, steps: 0 }

  return (side, time) => {
    const isNext = side === last.side && time - last.time < (last.steps > 0 ? NEXT : SECOND)
    last = { side, time, steps: isNext ? last.steps + 1 : 0 }
    return last.steps
  }
}

/**
 * Two and more taps at a side of the video. The player has them too, but only while its buttons are shown.
 * @param {HTMLElement} container of the player
 * @param {(side: 1 | -1, steps: number) => boolean} onTaps false when it cannot seek
 */
export function followDoubleTap(container, onTaps) {
  const count = countTaps()
  let start = null

  container.addEventListener('touchstart', ({ touches: [touch, second] }) => {
    start = second ? null : { x: touch.clientX, y: touch.clientY }
  }, { passive: true, capture: true })

  container.addEventListener('touchend', (event) => {
    // The two areas of the player at the sides, under its buttons and menus
    const area = event.target.closest('.shaka-hidden-fast-forward-container, .shaka-hidden-rewind-container')
    const { clientX, clientY } = event.changedTouches[0]
    if (!area || !start || Math.hypot(clientX - start.x, clientY - start.y) > MOVED) { return }

    const side = area.classList.contains('shaka-hidden-rewind-container') ? -1 : 1
    const steps = count(side, event.timeStamp)
    if (steps > 0 && onTaps(side, steps)) {
      // Not a tap for the player, and no click
      event.stopPropagation()
      event.preventDefault()
    }
  }, true)
}
