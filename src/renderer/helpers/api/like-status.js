/**
 * How the user rated the videos of this run. A video that is shown again has its mark at once, and needs no new request.
 * This file has no imports, so that the tests can use it without a build.
 */

/** @typedef {'LIKE' | 'DISLIKE' | 'INDIFFERENT'} LikeStatus */

/** @type {Map<string, LikeStatus>} */
const known = new Map()

/** @param {string} videoId */
export const getKnownLikeStatus = (videoId) => known.get(videoId)

/** Another account has other ones */
export const forgetLikeStatuses = () => known.clear()

/**
 * @param {string} videoId
 * @param {() => Promise<LikeStatus | undefined>} ask
 */
export async function readLikeStatus(videoId, ask) {
  if (known.has(videoId)) { return known.get(videoId) }
  const status = await ask()
  // The user can rate the video while this waits
  if (status && !known.has(videoId)) { known.set(videoId, status) }
  return known.get(videoId) ?? 'INDIFFERENT'
}

/**
 * @param {string} videoId
 * @param {LikeStatus} to
 * @param {() => Promise<void>} send
 */
export async function changeLikeStatus(videoId, to, send) {
  const from = known.get(videoId)
  known.set(videoId, to)
  try {
    await send()
  } catch (error) {
    if (from) { known.set(videoId, from) } else { known.delete(videoId) }
    throw error
  }
}
