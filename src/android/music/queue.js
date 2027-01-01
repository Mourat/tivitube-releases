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

/** The song as its music video. That is another recording, so its sound stays known @param {import('./parse').Song} song */
export const asVideo = (song) => song.clipId && song.clipId !== song.videoId ? { ...song, videoId: song.clipId, soundId: song.videoId } : song

/** Back from a video that YouTube does not give @param {import('./parse').Song} song */
export const asSound = (song) => ({ ...song, videoId: song.soundId, soundId: undefined, clipId: '' })

/** @param {{ videoId: string, soundId?: string }[]} known @param {{ videoId: string }[]} songs */
export function withoutKnown(known, songs) {
  const ids = new Set(known.flatMap(({ videoId, soundId }) => [videoId, soundId]))
  return songs.filter(({ videoId }) => !ids.has(videoId) && ids.add(videoId))
}

/** As many squares as fill a square, none smaller than a third of it: a cover is never cut or stretched (owner's wish) */
const COVER_SIZES = [9, 6, 4, 1]

/** A playlist shows its first songs, always the same ones, so that it can be recognised @param {string[]} pictures */
export function coverOf(pictures) {
  const known = pictures.filter(Boolean)
  return known.slice(0, COVER_SIZES.find(size => known.length >= size))
}
