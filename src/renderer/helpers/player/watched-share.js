/**
 * How much of a video was really watched: a jump forward adds nothing, and a part seen twice counts once.
 * shortcut: only since the app was started, keep it with the history when a video watched in two evenings must count whole
 */
let watched = { id: '', seconds: new Set() }

/**
 * @param {string} id
 * @param {Pick<HTMLVideoElement, 'played' | 'duration'>} video the player can be a new one when the video was opened again
 * @returns {number} from 0 to 1
 */
export function getWatchedShare(id, { played, duration }) {
  if (watched.id !== id) { watched = { id, seconds: new Set() } }
  if (!Number.isFinite(duration) || duration <= 0) { return 0 }

  for (let i = 0; i < played.length; i++) {
    for (let second = Math.round(played.start(i)); second < Math.round(played.end(i)); second++) { watched.seconds.add(second) }
  }
  return Math.min(watched.seconds.size / duration, 1)
}
