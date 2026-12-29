/**
 * The number before the "p", counted the way shaka does for its labels: a film without its black bars keeps 1080
 * @param {number} width
 * @param {number} height
 */
export function qualityOf(width, height) {
  return Math.max(Math.min(width, height), Math.round(Math.max(width, height) * 9 / 16))
}

/**
 * What the picture really has, when that is not the quality that the menu names. The sizes that YouTube tells can be a
 * few lines off.
 * @param {{ videoWidth: number, videoHeight: number }} video
 * @param {{ width: number, height: number } | undefined} chosen
 * @returns {string} empty when the menu is right or nothing is shown yet
 */
export function differentQuality({ videoWidth, videoHeight }, chosen) {
  const shown = qualityOf(videoWidth, videoHeight)
  if (shown === 0) { return '' }

  const expected = chosen ? qualityOf(chosen.width, chosen.height) : 0
  return Math.abs(shown - expected) > expected * 0.05 ? `${shown}p` : ''
}
