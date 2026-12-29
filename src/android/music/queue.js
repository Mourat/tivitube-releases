/** The order of the songs. This file has no imports, so that the tests can use it without a build. */

/**
 * The songs after the present one in a new order, the ones before it stay
 * @template T
 * @param {T[]} songs
 * @param {number} index of the present one
 * @param {() => number} [random]
 * @returns {T[]}
 */
export function shuffleAfter(songs, index, random = Math.random) {
  const rest = songs.slice(index + 1)
  for (let i = rest.length - 1; i > 0; i--) {
    const other = Math.floor(random() * (i + 1));
    [rest[i], rest[other]] = [rest[other], rest[i]]
  }
  return [...songs.slice(0, index + 1), ...rest]
}

/**
 * Back to the old order. What was added meanwhile stays at the end
 * @template T
 * @param {T[]} songs
 * @param {T[]} original
 * @returns {T[]}
 */
export function unshuffle(songs, original) {
  return [...original.filter(song => songs.includes(song)), ...songs.filter(song => !original.includes(song))]
}

/**
 * @param {number} index
 * @param {number} length
 * @param {'off' | 'all' | 'one'} repeat
 * @param {boolean} [hasEnded] false: the user has pressed the button
 * @returns {number} -1: nothing comes next
 */
export function nextIndex(index, length, repeat, hasEnded = false) {
  if (hasEnded && repeat === 'one') { return index }
  if (index + 1 < length) { return index + 1 }
  return repeat === 'all' && length > 0 ? 0 : -1
}

/**
 * What the user wants with a swipe over the cover. A short quick one counts as much as a long slow one
 * @param {number} distance in pixels, below 0 to the left
 * @param {number} time in milliseconds
 * @param {number} width of the screen
 * @returns {-1 | 0 | 1} the song before, the same one, the next one
 */
export function swipeStep(distance, time, width) {
  const way = Math.abs(distance)
  const isMeant = way > width / 3 || (way > 24 && way / time > 0.4)
  return isMeant ? (distance < 0 ? 1 : -1) : 0
}

/** @param {{ videoId: string }[]} known @param {{ videoId: string }[]} songs */
export function withoutKnown(known, songs) {
  const ids = new Set(known.map(({ videoId }) => videoId))
  return songs.filter(({ videoId }) => !ids.has(videoId) && ids.add(videoId))
}
