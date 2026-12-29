/** The main colour of a cover, for the background of the player. This file has no imports, so that the tests can use it without a build. */

/** Most saturated background in the YouTube Music app, in percent */
const MAX_SATURATION = 56
/** Below this share of colour the cover counts as black and white */
const MIN_COLOR = 0.004

/**
 * A small part in a strong colour counts more than a large pale one, as in the YouTube Music app
 * @param {ArrayLike<number>} pixels RGBA, one byte each
 * @returns {{ hue: number, saturation: number }} in degrees and percent, for hsl()
 */
export function mainColor(pixels) {
  // Twelve parts of the circle of colours, red in the middle of the first one
  const parts = Array.from({ length: 12 }, () => ({ weight: 0, offset: 0, saturation: 0 }))
  for (let i = 0; i < pixels.length; i += 4) {
    const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]]
    const max = Math.max(r, g, b)
    const range = max - Math.min(r, g, b)
    if (range === 0) { continue }

    const sextant = max === r ? (g - b) / range : max === g ? 2 + (b - r) / range : 4 + (r - g) / range
    const place = sextant * 2
    const nearest = Math.round(place)
    const saturation = range / max
    const weight = saturation ** 2 * max / 255
    const part = parts[(nearest + 12) % 12]
    part.weight += weight
    part.offset += weight * (place - nearest)
    part.saturation += weight * saturation
  }

  const best = parts.reduce((a, b) => b.weight > a.weight ? b : a)
  if (best.weight <= pixels.length / 4 * MIN_COLOR) { return { hue: 0, saturation: 0 } }
  return {
    hue: Math.round((parts.indexOf(best) + best.offset / best.weight) * 30 + 360) % 360,
    saturation: Math.round(Math.min(best.saturation / best.weight * 100, MAX_SATURATION))
  }
}
