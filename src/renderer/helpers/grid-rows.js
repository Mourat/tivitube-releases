const GAP = 16
const VIDEO_WIDTH = 325
const SHORT_WIDTH = 220
/** Wider ones look like a mistake */
const MAX_SHORT_WIDTH = 400
/** The site counts the open menu from this width of the window */
const WIDE_WINDOW = 1312
const MENU_WIDTH = 240
const ICONS_WIDTH = 72
/** Both sides of a feed and the scroll bar */
const FEED_MARGINS = 48 + 15

/**
 * Room for a feed, the same with an open and a closed menu: no video leaves its row when the menu opens, they only
 * become narrower. In a narrow window the menu does not count, or there would be one video less all the time
 * @param {number} windowWidth
 */
export function feedWidth(windowWidth) {
  let menu = 0
  if (windowWidth >= WIDE_WINDOW) { menu = MENU_WIDTH } else if (windowWidth > 680) { menu = ICONS_WIDTH }

  return windowWidth - menu - FEED_MARGINS
}

/** @param {number} width */
export function videoColumns(width) {
  return Math.max(Math.floor((width + GAP) / (VIDEO_WIDTH + GAP)), 1)
}

/**
 * On a very wide screen a few shorts become wider, so that they still fill the row
 * @param {number} width
 * @param {number} count
 */
export function shortColumns(width, count) {
  if (process.env.IS_ANDROID) { return 2 }

  const columns = Math.max(Math.floor((width + GAP) / (SHORT_WIDTH + GAP)), 1)
  return count > 0 && count < columns && width / count <= MAX_SHORT_WIDTH ? count : columns
}

/**
 * How many of the items make full rows. A single row that is not full stays, as it is all there is
 * @param {number} count
 * @param {number} columns
 */
export function countInFullRows(count, columns) {
  return count < columns ? count : count - count % columns
}
