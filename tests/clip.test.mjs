import assert from 'node:assert/strict'
import { test } from 'node:test'

import { chooseClipFormat, hasRateOfMovement, isMoving } from '../src/android/music/clip-rules.js'

const format = (lines, rate, codec = 'avc1.4d401e') => ({ mimeType: `video/mp4; codecs="${codec}"`, width: Math.round(lines * 16 / 9), height: lines, rate })

test('the rate tells a cover that stands still from a video', () => {
  assert.equal(hasRateOfMovement([format(144, 30_000), format(360, 143_000), format(1080, 2_000_000)]), true)
  assert.equal(hasRateOfMovement([format(144, 90_000), format(360, 30_000), format(1080, 200_000)]), false)
  assert.equal(hasRateOfMovement([format(360, 900_000, 'av01.0.01M.08')]), false, 'nothing that every device plays')
  assert.equal(hasRateOfMovement([]), false)
})

test('small pictures of the video', () => {
  const picture = (...values) => values.flatMap(value => [value, value, value, 255])
  const cover = picture(200, 40, 90, 10)
  assert.equal(isMoving([picture(0, 0, 0, 0), cover, cover, cover, picture(200, 40, 90, 14)]), false, 'only the title is different')
  assert.equal(isMoving([picture(10, 40, 90, 10), picture(90, 10, 20, 60), picture(30, 80, 20, 0), picture(0, 40, 99, 50)]), true)
  assert.equal(isMoving([cover]), false)
})

test('the quality of the video', () => {
  assert.equal(chooseClipFormat([format(1080, 1), format(360, 1), format(720, 1)], 720).height, 720)
  assert.equal(chooseClipFormat([{ ...format(1080, 1), width: 720, height: 1280 }], 720).height, 1280)
  assert.equal(chooseClipFormat([], 720), undefined)
  const vp9 = lines => ({ ...format(lines, 1), mimeType: 'video/webm; codecs="vp9"' })
  assert.equal(chooseClipFormat([vp9(1080), vp9(2160), format(360, 1)], 1080).height, 360, 'H.264 first')
  assert.equal(chooseClipFormat([vp9(2160), vp9(1080)], 1080).height, 1080, 'VP9 when the other one does not play')
})
