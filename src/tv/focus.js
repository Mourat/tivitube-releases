/**
 * The arrows of the remote. The page is a tree of groups: [data-row], [data-column] and [data-grid="columns"].
 * An arrow moves inside the nearest group that has something on that side, and a group remembers its last place.
 * Places on the screen do not count, as the rows are still moving when the next key comes.
 */

const GROUP = '[data-row], [data-column], [data-grid]'
const LONG_PRESS = 500

/** @type {WeakMap<Element, Element>} group and its last child with the focus */
const remembered = new WeakMap()

/**
 * @param {'row' | 'column' | 'grid'} kind
 * @param {number} columns of a grid
 * @param {number} index
 * @param {number} length
 * @param {'left' | 'right' | 'up' | 'down'} direction
 * @returns {number} the next index, -1: the group has nothing on that side
 */
export function step(kind, columns, index, length, direction) {
  const isForward = direction === 'right' || direction === 'down'
  const isHorizontal = direction === 'left' || direction === 'right'

  if (kind !== 'grid') {
    const next = index + (isForward ? 1 : -1)
    return isHorizontal === (kind === 'row') && next >= 0 && next < length ? next : -1
  }
  if (isHorizontal) {
    const next = index + (isForward ? 1 : -1)
    return next >= 0 && next < length && Math.floor(next / columns) === Math.floor(index / columns) ? next : -1
  }
  if (!isForward) { return index - columns }
  // The last line can be shorter
  const hasLineBelow = Math.floor(index / columns) < Math.floor((length - 1) / columns)
  return hasLineBelow ? Math.min(index + columns, length - 1) : -1
}

const isShown = (element) => element.getClientRects().length > 0

/** @param {Element} group */
function getChildren(group) {
  return [...group.querySelectorAll(`button:not(:disabled), ${GROUP}`)]
    .filter(element => element.parentElement.closest(GROUP) === group && isShown(element) && enter(element))
}

/**
 * The button that gets the focus with this group: the chosen one, the last one, or the first one
 * @param {Element} element
 * @returns {HTMLElement | undefined}
 */
function enter(element) {
  if (!element.matches(GROUP)) { return element }

  const last = remembered.get(element)
  const chosen = element.hasAttribute('data-chosen') ? element.querySelector('[aria-current=page], [aria-checked=true]') : null
  for (const child of [chosen, last]) {
    if (child && element.contains(child) && isShown(child)) { return enter(child) }
  }
  return getChildren(element).map(enter)[0]
}

/** @param {Element | null | undefined} element a button or a group */
export function focusIn(element) {
  const button = element && enter(element)
  button?.focus({ preventScroll: true })
  return Boolean(button)
}

/** @param {'left' | 'right' | 'up' | 'down'} direction */
function move(direction) {
  let element = document.activeElement
  if (!element || element === document.body) { return focusIn(document.querySelector(GROUP)) }

  // A panel keeps the focus
  while (!element.hasAttribute('data-trap')) {
    const group = element.parentElement?.closest(GROUP)
    if (!group) { return false }

    const children = getChildren(group)
    const kind = 'row' in group.dataset ? 'row' : 'column' in group.dataset ? 'column' : 'grid'
    const next = step(kind, Number(group.dataset.grid), children.indexOf(element), children.length, direction)
    if (next >= 0) { return focusIn(children[next]) }
    element = group
  }
  return false
}

const DIRECTIONS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }

/** Once, when the app starts */
export function followRemote() {
  /** @type {Element | null} the button that OK holds */
  let pressed = null
  let pressTimer

  document.addEventListener('focusin', ({ target }) => {
    for (let child = target; child; child = child.parentElement?.closest(GROUP)) {
      const group = child.parentElement?.closest(GROUP)
      if (group) { remembered.set(group, child) }
    }
  })

  // The web view of Android gives a held key as many new presses: mark them before anyone reads `repeat`
  const held = new Set()
  window.addEventListener('keydown', (event) => {
    if (held.has(event.key)) { Object.defineProperty(event, 'repeat', { value: true }) }
    held.add(event.key)
  }, { capture: true })
  window.addEventListener('keyup', ({ key }) => held.delete(key), { capture: true })
  window.addEventListener('blur', () => held.clear())

  window.addEventListener('keydown', (event) => {
    if (event.defaultPrevented) { return }

    if (event.key in DIRECTIONS) {
      event.preventDefault()
      move(DIRECTIONS[event.key])
    } else if (event.key === 'Enter' && document.activeElement?.matches('button')) {
      event.preventDefault()
      if (event.repeat || pressed) { return }

      const button = document.activeElement
      pressed = button
      pressTimer = setTimeout(() => {
        pressed = null
        // Without a menu a long press is a short one
        if (button.dispatchEvent(new CustomEvent('longpress', { cancelable: true }))) { button.click() }
      }, LONG_PRESS)
    }
  })

  window.addEventListener('keyup', ({ key }) => {
    if (key !== 'Enter') { return }
    clearTimeout(pressTimer)
    const button = pressed
    pressed = null
    if (button === document.activeElement) { button?.click() }
  })
}

/** A page that has just loaded, or lost the button with the focus, gets the focus again */
export function keepFocus() {
  let isWaiting = false
  new MutationObserver(() => {
    if (isWaiting) { return }
    isWaiting = true
    requestAnimationFrame(() => {
      isWaiting = false
      const { activeElement } = document
      const trap = [...document.querySelectorAll('[data-trap]')].findLast(isShown)
      if (trap ? !trap.contains(activeElement) : activeElement === document.body || !isShown(activeElement)) {
        focusIn(trap ?? document.querySelector('main'))
      }
    })
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] })
}
