import assert from 'node:assert/strict'
import { test } from 'node:test'

import { chooseClipFormat, choosePieces, hasRateOfMovement, isMoving } from '../src/android/music/clip-rules.js'

const format = (lines, rate, codec = 'avc1.4d401e') => ({ mimeType: `video/mp4; codecs="${codec}"`, width: Math.round(lines * 16 / 9), height: lines, rate })

test('the rate tells a cover that stands still from a video', () => {
  assert.equal(hasRateOfMovement([format(144, 30_000), format(360, 143_000), format(1080, 2_000_000)]), true)
  assert.equal(hasRateOfMovement([format(144, 90_000), format(360, 30_000), format(1080, 200_000)]), false)
  assert.equal(hasRateOfMovement([format(360, 900_000, 'av01.0.01M.08')]), false, 'nothing that every phone plays')
  assert.equal(hasRateOfMovement([]), false)
})

test('small pictures of the video', () => {
  const picture = (...values) => values.flatMap(value => [value, value, value, 255])
  const cover = picture(200, 40, 90, 10)
  assert.equal(isMoving([picture(0, 0, 0, 0), cover, cover, cover, picture(200, 40, 90, 14)]), false, 'only the title is different')
  assert.equal(isMoving([picture(10, 40, 90, 10), picture(90, 10, 20, 60), picture(30, 80, 20, 0), picture(0, 40, 99, 50)]), true)
  assert.equal(isMoving([cover]), false)
})

test('quality and part of the video', () => {
  assert.equal(chooseClipFormat([format(1080, 1), format(360, 1), format(720, 1)]).height, 720)
  assert.equal(chooseClipFormat([{ ...format(1080, 1), width: 720, height: 1280 }]).height, 1280)
  assert.equal(chooseClipFormat([]), undefined)

  const pieces = Array.from({ length: 36 }, (_, i) => ({ startTime: i * 5, endTime: i * 5 + 5 }))
  assert.deepEqual(choosePieces(pieces, 0).map(({ startTime }) => startTime), [15, 20, 25, 30])
  assert.deepEqual(choosePieces(pieces, 1).map(({ startTime }) => startTime), [140, 145, 150, 155])
  assert.deepEqual(choosePieces(pieces.slice(0, 2), 0.5), pieces.slice(0, 2), 'a short one is taken whole')
  assert.equal(choosePieces([{ startTime: 0, endTime: 60 }], 1).length, 1)
})
