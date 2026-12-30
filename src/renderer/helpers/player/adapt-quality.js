/** The speed is that of the last seconds in which something was being loaded */
const WINDOW = 10_000
/** A connection that has just become slow shows in this part of them */
const LATEST = 4_000
/** Older than the last one. With a lot in reserve little is loaded, and a slow time long ago would still count */
const OLDEST = 30_000

/** With fewer seconds in reserve the video may stop soon */
export const LITTLE = 10

/** @param {() => number} now */
export function createSpeedMeter(now = Date.now) {
  /** @type {{ at: number, ms: number, bytes: number }[]} */
  let samples = []
  let loading = 0
  let last = 0

  const note = (bytes) => {
    const time = now()
    if (loading > 0) { samples.push({ at: time, ms: time - last, bytes }) }
    last = time

    samples = samples.filter(({ at }) => samples.at(-1).at - at <= OLDEST)
    let ms = 0
    const oldest = samples.findLastIndex(sample => (ms += sample.ms) > WINDOW)
    if (oldest > 0) { samples = samples.slice(oldest) }
  }

  return {
    start() { note(0); loading++ },
    received: note,
    stop() { note(0); loading-- },

    /** @returns {number | null} bits per second. Null: not known, or no answer at all, which is no slow connection */
    speed() {
      note(0)
      let [ms, bytes, latest] = [0, 0, Infinity]
      for (const sample of samples.toReversed()) {
        ms += sample.ms
        bytes += sample.bytes
        if (ms <= LATEST && ms > LATEST / 2 && bytes > 0) { latest = bytes / ms }
      }
      return bytes === 0 || ms < 300 ? null : Math.min(latest, bytes / ms) * 8000
    }
  }
}

/** Everything that is loaded for videos goes through one line */
export const speedMeter = createSpeedMeter()

/** A quality needs this much more speed than it weighs */
const RESERVE = 1.3

/**
 * @typedef {{ quality: number, bandwidth: number }} Level
 * @param {object} state
 * @param {Level[]} state.levels from the lowest
 * @param {number} state.current
 * @param {number} state.wanted the choice of the user
 * @param {number | null} state.speed
 * @param {number} state.ahead seconds that are loaded and not yet played
 * @param {number} state.left seconds to the end of the video
 * @param {number} state.since seconds since the last change, seek or start
 * @param {number} state.failed higher qualities that were tried and were too heavy
 * @returns {number | null} the quality to change to
 */
export function adaptQuality({ levels, current, wanted, speed, ahead, left, since, failed }) {
  const now = levels.find(({ quality }) => quality === current)
  if (!now || ahead >= left - 1) { return null }

  const fits = speed === null ? undefined : levels.findLast(({ quality, bandwidth }) => quality <= wanted && bandwidth * RESERVE <= speed)

  if (ahead < LITTLE) {
    // With enough speed it is the server that waits, and a lower quality would not help
    if (since < 5 || speed === null || speed > now.bandwidth * 1.1) { return null }
    const lower = Math.min((fits ?? levels[0]).quality, current)
    return lower < current ? lower : null
  }

  if (current >= wanted || left < 30) { return null }

  // Each failure doubles the wait, up to 8 minutes
  const patience = 2 ** Math.min(failed, 3)
  if (ahead >= 20 && since >= 20 * patience && fits?.quality > current) { return fits.quality }
  // Small pieces say little about the speed, so with a lot in reserve one step is simply tried
  if (ahead >= 45 && since >= 60 * patience) { return levels.find(({ quality }) => quality > current).quality }
  return null
}
