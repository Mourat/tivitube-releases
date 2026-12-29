/** Shorter movements are taps */
const START = 10

/**
 * Follows a finger that moves up or down, or in any direction.
 * @param {HTMLElement} element
 * @param {{
 *   canStart: (direction: 1 | -1, target: Element) => boolean, 1 is down
 *   onMove: (distance: number, across: number) => void,
 *   onEnd: (distance: number, speed: number, speedAcross: number) => void, speed in pixels per millisecond
 *   isFree?: () => boolean, moves sideways too
 * }} handlers
 */
export function followDrag(element, { canStart, onMove, onEnd, isFree = () => false }) {
  /** @type {{x: number, y: number, target: Element, isActive: boolean, last: {x: number, y: number, time: number}[]} | null} */
  let drag = null

  // All of them on the way down: the areas for a double tap at both sides of the video keep the events for themselves
  element.addEventListener('touchstart', ({ touches, target }) => {
    if (touches.length > 1) {
      if (drag?.isActive) { onEnd(0, 0, 0) }
      drag = null
      return
    }
    const { clientX: x, clientY: y } = touches[0]
    drag = { x, y, target, isActive: false, last: [] }
  }, { passive: true, capture: true })

  element.addEventListener('touchmove', (event) => {
    if (!drag) { return }
    const { clientX, clientY } = event.touches[0]
    const distance = clientY - drag.y

    if (!drag.isActive) {
      const across = Math.abs(clientX - drag.x)
      if (Math.max(Math.abs(distance), across) < START) { return }
      if ((across > Math.abs(distance) && !isFree()) || !canStart(distance > 0 ? 1 : -1, drag.target)) {
        drag = null
        return
      }
      drag.isActive = true
      // Not from here: the first event of a fast finger can be far away already
      drag.y += Math.sign(distance) * START
    }

    // No scroll and no click at the end
    if (event.cancelable) { event.preventDefault() }
    drag.last = [...drag.last, { x: clientX, y: clientY, time: event.timeStamp }].slice(-4)
    onMove(clientY - drag.y, clientX - drag.x)
  }, { passive: false, capture: true })

  const end = (event) => {
    if (drag?.isActive) {
      // For the player it would be a tap
      event.stopPropagation()
      const { clientX: x, clientY: y } = event.changedTouches[0]
      // A busy page gets no event for the last part of the way
      if (x !== drag.last.at(-1).x || y !== drag.last.at(-1).y) { drag.last.push({ x, y, time: event.timeStamp }) }
      const [first] = drag.last
      const last = drag.last.at(-1)
      const wasHeld = event.timeStamp - last.time > 80
      const time = last.time - first.time
      if (event.type === 'touchcancel') {
        onEnd(0, 0, 0)
      } else if (wasHeld || time === 0) {
        onEnd(last.y - drag.y, 0, 0)
      } else {
        onEnd(last.y - drag.y, (last.y - first.y) / time, (last.x - first.x) / time)
      }
    }
    drag = null
  }
  element.addEventListener('touchend', end, true)
  element.addEventListener('touchcancel', end, true)
}
