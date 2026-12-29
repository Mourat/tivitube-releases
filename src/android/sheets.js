/**
 * Every menu and question is a sheet from the bottom of the screen, as in Android itself:
 * it slides away when it is closed, and a finger can pull it down.
 * The menu of a video in the lists is a popup, as in the YouTube app.
 */

import { followDrag } from './drag'
import { closeWithBack } from './navigation'

const LEAVING = 'leavingSheet'
const PLAYER_MENUS = '.shaka-overflow-menu, .shaka-settings-menu'

/** @param {Element} node */
const isSheet = (node) => node.matches?.('.prompt, .voiceOver > .menu, .videoDownload > .menu') && !node.querySelector('.popup')

/** @param {Element} node a question lies in its own dark background */
const getCard = (node) => node.querySelector(':scope > .promptCard') ?? node

/** Vue has already taken the sheet away, so it comes back to its place until it has slid out */
function slideOut(node, parent, before) {
  if (!parent.isConnected) { return }
  node.classList.add(LEAVING)
  node.inert = true
  parent.insertBefore(node, before?.parentNode === parent ? before : null)
  const card = getCard(node)
  // Else it would first slide in again
  card.style.animation = node.style.animation = 'none'
  const time = { duration: 200, fill: 'forwards' }
  node.animate(node === card ? { boxShadow: '0 0 0 100vmax transparent' } : { backgroundColor: 'transparent' }, time)
  const slide = card.animate({ transform: [card.style.transform || 'none', 'translateY(100%)'] },
    { ...time, easing: 'cubic-bezier(0.3, 0, 0.8, 0.15)' })
  slide.finished.finally(() => node.remove())
}

/**
 * @param {HTMLElement} card
 * @param {() => void} close
 */
export function pullDownToClose(card, close) {
  followDrag(card, {
    canStart: (direction, target) => {
      if (direction === -1 || target.closest('input[type="range"]')) { return false }
      for (let element = target; element !== card.parentElement; element = element.parentElement) {
        if (element.scrollTop > 0) { return false }
      }
      return true
    },
    onMove: (distance) => { card.style.transform = `translateY(${Math.max(distance, 0)}px)` },
    onEnd: (distance, speed) => {
      if (distance > Math.min(120, card.offsetHeight / 2) || speed > 0.5) {
        close()
      } else {
        card.animate({ transform: [card.style.transform, 'none'] }, 150)
        card.style.transform = ''
      }
    }
  })
}

/**
 * The player keeps its menus and only hides them. phone.css slides them out
 * @param {HTMLElement} menu
 */
function preparePlayerMenu(menu) {
  // The player hides its menus after a click anywhere
  const close = () => window.dispatchEvent(new MouseEvent('click'))
  let forgetBack = null
  new MutationObserver(() => {
    const isOpen = !menu.classList.contains('shaka-hidden')
    if (isOpen === !!forgetBack) { return }
    if (isOpen) {
      menu.style.transform = ''
      forgetBack = closeWithBack(close)
    } else {
      forgetBack()
      forgetBack = null
    }
  }).observe(menu, { attributeFilter: ['class'] })
  pullDownToClose(menu, () => {
    menu.style.transform = ''
    close()
  })
}

const sheets = new WeakSet()

new MutationObserver((records) => {
  for (const { addedNodes, removedNodes, target, nextSibling } of records) {
    for (const node of removedNodes) {
      // A page that goes away takes its sheets with it
      if (sheets.has(node) && !node.isConnected && !node.classList.contains(LEAVING)) { slideOut(node, target, nextSibling) }
    }
    for (const node of addedNodes) {
      if (node.querySelectorAll) {
        for (const menu of [node, ...node.querySelectorAll(PLAYER_MENUS)]) {
          if (!menu.matches(PLAYER_MENUS) || sheets.has(menu)) { continue }
          sheets.add(menu)
          preparePlayerMenu(menu)
        }
      }
      if (!isSheet(node) || sheets.has(node)) { continue }
      sheets.add(node)
      pullDownToClose(getCard(node), window.tivitubeBack)
    }
  }
}).observe(document.documentElement, { childList: true, subtree: true })
