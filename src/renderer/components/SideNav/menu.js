import { ref } from 'vue'

const STORAGE_KEY = 'menuExpanded'

/** Narrower windows have the bar at the bottom, and the menu opens above the page. Else it narrows the page (the site needs 1312px for that) */
const wideWindow = window.matchMedia('(width > 680px)')

const expandedByUser = ref(localStorage.getItem(STORAGE_KEY) === 'true')
const isWide = ref(wideWindow.matches)
wideWindow.addEventListener('change', ({ matches }) => { isWide.value = matches })

/** The menu lies above the darkened page */
export const isDrawerOpen = ref(false)

/** The menu stands beside the page */
export const isMenuExpanded = () => expandedByUser.value && isWide.value

/** @param {string} path */
export const isWatchPath = (path) => path.startsWith('/watch/')

/** @param {string} path of the current page */
export function toggleMenu(path) {
  if (isDrawerOpen.value || isWatchPath(path) || !isWide.value) {
    isDrawerOpen.value = !isDrawerOpen.value
  } else {
    expandedByUser.value = !expandedByUser.value
    localStorage.setItem(STORAGE_KEY, expandedByUser.value)
  }
}
