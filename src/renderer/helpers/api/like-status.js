/**
 * How the user rated the videos. A video that is shown again has its mark at once, and needs no new request.
 * This file has no imports, so that the tests can use it without a build.
 */

/** @typedef {'LIKE' | 'DISLIKE' | 'INDIFFERENT'} LikeStatus */

/** The last ratings given here stay after a reload: YouTube can take a while to tell them */
const STORE = 'likeStatuses'
const MOST = 500

/** What YouTube told. Not stored: the user can rate a video in another place @type {Map<string, LikeStatus>} */
const told = new Map()

/** @returns {Map<string, LikeStatus>} of all tabs */
const readGiven = () => new Map(JSON.parse(localStorage.getItem(STORE) ?? '[]'))

/** @param {string} videoId @param {LikeStatus | undefined} status */
function saveGiven(videoId, status) {
  const given = readGiven()
  given.delete(videoId)
  if (status) { given.set(videoId, status) }
  localStorage.setItem(STORE, JSON.stringify([...given].slice(-MOST)))
}

/** @param {string} videoId */
export const getKnownLikeStatus = (videoId) => readGiven().get(videoId) ?? told.get(videoId)

/** What came with another answer needs no request of its own @param {string} videoId @param {LikeStatus | undefined} status */
export function noteLikeStatus(videoId, status) {
  if (status) { told.set(videoId, status) }
}

/** Another account has other ones */
export function forgetLikeStatuses() {
  told.clear()
  localStorage.removeItem(STORE)
}

/**
 * @param {string} videoId
 * @param {() => Promise<LikeStatus | undefined>} ask
 */
export async function readLikeStatus(videoId, ask) {
  const known = getKnownLikeStatus(videoId)
  if (known) { return known }

  const status = await ask()
  if (status) { told.set(videoId, status) }
  // The user can rate the video while this waits
  return getKnownLikeStatus(videoId) ?? 'INDIFFERENT'
}

/**
 * @param {string} videoId
 * @param {LikeStatus} to
 * @param {() => Promise<void>} send
 */
export async function changeLikeStatus(videoId, to, send) {
  const from = readGiven().get(videoId)
  saveGiven(videoId, to)
  try {
    await send()
  } catch (error) {
    saveGiven(videoId, from)
    throw error
  }
}
