import { nextTick } from 'vue'

/** Not the frame that still leaves */
const PANEL = '.shortsPanel:not([inert])'

/** @type {Animation[]} */
let running = []

/**
 * The panel comes from the right edge of the window and pushes the short aside, as on youtube.com.
 * On the way back its content fades at once, and only the thin frame leaves
 * @param {HTMLElement} layout
 * @param {() => void} change opens or closes the panel
 */
export async function slidePanel(layout, change) {
  const video = layout.querySelector('.videoArea')
  const oldPanel = layout.querySelector(PANEL)
  const oldPlace = oldPanel?.getBoundingClientRect()
  const scrollTop = oldPanel?.lastElementChild.scrollTop
  const oldLeft = video.getBoundingClientRect().left

  change()
  await nextTick()

  running.forEach(animation => animation.cancel())
  running = []

  const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 300
  const slide = (element, from, to) => {
    const animation = element.animate({ translate: [`${from}px`, `${to}px`] }, { duration })
    running.push(animation)
    return animation
  }

  const distance = oldLeft - video.getBoundingClientRect().left
  layout.querySelectorAll('.shortPicture, .videoArea, .profileRow, .titleBlock, .videoOptions')
    .forEach(element => slide(element, distance, 0))

  const panel = layout.querySelector(PANEL)
  if (panel && !oldPanel) {
    slide(panel, window.innerWidth - panel.getBoundingClientRect().left, 0)
  } else if (oldPanel && !panel) {
    const frame = oldPanel.cloneNode(true)
    const { left, top, width, height } = oldPlace
    Object.assign(frame.style, {
      blockSize: `${height}px`, inlineSize: `${width}px`, inset: `${top}px auto auto ${left}px`, margin: 0, position: 'fixed'
    })
    frame.inert = true
    layout.append(frame)
    frame.lastElementChild.scrollTop = scrollTop

    const fade = { duration: duration / 4, fill: 'forwards' }
    frame.animate({ backgroundColor: 'transparent' }, fade)
    for (const part of frame.children) { part.animate({ opacity: 0 }, fade) }

    const animation = slide(frame, 0, window.innerWidth - left)
    animation.onfinish = animation.oncancel = () => frame.remove()
  }
}
