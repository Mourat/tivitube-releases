/** What the lists show about their videos. The page of a video has this at once, and waits for the rest. */

/** @typedef {{ title: string, views: string, picture: string }} KnownVideo */

const LIMIT = 500

/** @type {Map<string, KnownVideo>} */
const known = new Map()

/**
 * @param {string} id
 * @param {KnownVideo} video
 */
export function rememberVideo(id, video) {
  // The oldest one is the first to go
  known.delete(id)
  known.set(id, video)
  if (known.size > LIMIT) { known.delete(known.keys().next().value) }
}

/**
 * A video that no list has shown, for example from a link, has only its picture.
 * @param {string} id
 * @returns {KnownVideo}
 */
export function getKnownVideo(id) {
  return known.get(id) ?? { title: '', views: '', picture: `https://i.ytimg.com/vi/${id}/hq720.jpg` }
}
