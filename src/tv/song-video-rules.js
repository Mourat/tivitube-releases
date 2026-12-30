/** Which part of a song's video is loaded, and how the picture keeps up with the sound. See tests/song-video.test.mjs */

/** In seconds: loaded before and after the place that is shown */
const AHEAD = 30
const BEHIND = 30
/** Such a difference between picture and sound is not seen */
const EXACT = 0.04
/** A larger one is not worth waiting for. A jump itself takes a part of a second */
const JUMP = 1

/**
 * @param {{ startTime: number, endTime: number }[]} pieces of the whole video
 * @param {Set<number>} loaded
 * @param {number} time of the sound
 * @returns {number} the piece to load now, -1: enough is there
 */
export const nextPiece = (pieces, loaded, time) => pieces.findIndex(({ startTime, endTime }, i) => endTime > time && startTime < time + AHEAD && !loaded.has(i))

/** What is far from the sound, after a jump too @returns {number[]} */
export const oldPieces = (pieces, loaded, time) => [...loaded].filter(i => pieces[i].endTime < time - BEHIND || pieces[i].startTime > time + 2 * AHEAD)

/**
 * @param {number} sound the time of it
 * @param {number} picture the time of it
 * @returns {number | null} the speed of the picture, null: it has to jump
 */
export function speedFor(sound, picture) {
  const late = sound - picture
  if (Math.abs(late) > JUMP) { return null }
  return Math.abs(late) < EXACT ? 1 : 1 + Math.max(-0.1, Math.min(late, 0.1))
}
