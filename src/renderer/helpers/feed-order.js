/**
 * The order of Home in YouTube's app for phones (seen on 2026-12-28, without its polls, pictures and ads), from the
 * top and then again: how many shorts come together, or 0 for one video
 */
const STEPS = [
  4, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0,
  4, 0, 0, 0,
  4, 0, 0, 0, 0, 1, 0, 0, 0,
  4, 0, 0, 0, 0
]
export const FIRST_SHORTS = STEPS[0]

/**
 * Takes videos and shorts out of the lists as long as there are videos. What is already on the screen never moves:
 * shorts that come too late for their place wait for the next one
 * @template T
 * @param {{videos: T[], shorts: T[]}} waiting
 * @param {number} step where the last call stopped
 * @returns {{blocks: {isShorts: boolean, items: T[]}[], step: number}}
 */
export function arrangeFeed(waiting, step) {
  const blocks = []

  for (;; step++) {
    const count = STEPS[step % STEPS.length]

    if (count > 0) {
      if (waiting.shorts.length >= count) { blocks.push({ isShorts: true, items: waiting.shorts.splice(0, count) }) }
    } else if (waiting.videos.length === 0) {
      return { blocks, step }
    } else {
      if (blocks.at(-1)?.isShorts !== false) { blocks.push({ isShorts: false, items: [] }) }
      blocks.at(-1).items.push(waiting.videos.shift())
    }
  }
}
