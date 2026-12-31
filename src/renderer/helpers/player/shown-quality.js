/**
 * The number before the "p", counted the way shaka does for its labels: a film without its black bars keeps 1080
 * @param {number} width
 * @param {number} height
 */
export function qualityOf(width, height) {
  return Math.max(Math.min(width, height), Math.round(Math.max(width, height) * 9 / 16))
}

/**
 * The mark on the button of the settings, as on YouTube
 * @param {{ videoWidth: number, videoHeight: number }} video
 * @returns {string} empty for less than HD
 */
export function qualityMark({ videoWidth, videoHeight }) {
  // The sizes can be a few lines off
  const quality = qualityOf(videoWidth, videoHeight) * 1.05
  return [[4320, '8K'], [2160, '4K'], [1440, '2K'], [720, 'HD']].find(([least]) => quality >= least)?.[1] ?? ''
}
