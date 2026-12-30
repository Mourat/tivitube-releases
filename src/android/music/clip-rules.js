/** Which songs have a real video, and which part of it is shown. See tests/clip.test.mjs */

/** In seconds */
const LENGTH = 20
/** More lines would only cost traffic: the phone shows a narrow part of a wide picture */
const LINES = 720
/** Bits for each pixel in a second. A cover that stands still needs next to nothing, moving pictures 0.6 and more */
const MOVING_RATE = 0.25
/** Of 255: how much two pictures of one video differ */
const MOVING_CHANGE = 8

const linesOf = ({ width, height }) => Math.min(width, height)
/** H.264 plays on every phone without work for the processor */
const picturesOf = (formats) => formats.filter(({ mimeType }) => mimeType.startsWith('video/mp4; codecs="avc1')).sort((a, b) => linesOf(a) - linesOf(b))

/** @param {{ mimeType: string, width: number, height: number, rate: number }[]} formats @returns {boolean} */
export function hasRateOfMovement(formats) {
  const pictures = picturesOf(formats)
  const format = pictures.find(picture => linesOf(picture) >= 360) ?? pictures.at(-1)
  return !!format && format.rate / (format.width * format.height) >= MOVING_RATE
}

/**
 * A cover with a line of sound on it, or one text after another, needs some data too. Such pictures are nearly the same everywhere
 * @param {ArrayLike<number>[]} pictures the colours (RGBA) of small pictures from the whole video
 */
export function isMoving(pictures) {
  const changes = pictures.slice(1).map((picture, i) => {
    let sum = 0
    for (let place = 0; place < picture.length; place++) { sum += Math.abs(picture[place] - pictures[i][place]) }
    // The fourth value never changes
    return sum / (picture.length * 0.75)
  }).sort((a, b) => a - b)
  // The one in the middle: a title at the start does not count
  return changes.length > 0 && changes[Math.floor(changes.length / 2)] >= MOVING_CHANGE
}

/**
 * @template {{ mimeType: string, width: number, height: number }} T
 * @param {T[]} formats
 * @param {number} [lines] the most that the screen can show
 * @returns {T | undefined}
 */
export function chooseClipFormat(formats, lines = LINES) {
  const pictures = picturesOf(formats)
  return pictures.findLast(picture => linesOf(picture) <= lines) ?? pictures[0]
}

/**
 * Not from the first and the last tenth, where titles stand
 * @template {{ startTime: number, endTime: number }} T
 * @param {T[]} pieces of the whole video
 * @param {number} chance from 0 to 1, where in the video
 * @returns {T[]}
 */
export function choosePieces(pieces, chance) {
  const whole = pieces.at(-1).endTime
  const from = whole * 0.1 + Math.max(whole * 0.8 - LENGTH, 0) * chance
  const first = Math.max(pieces.findLastIndex(({ startTime }) => startTime <= from), 0)
  const end = pieces.findIndex(({ endTime }) => endTime >= pieces[first].startTime + LENGTH)
  return pieces.slice(first, end < 0 ? undefined : end + 1)
}
