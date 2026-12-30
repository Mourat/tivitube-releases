import assert from 'node:assert/strict'
import test from 'node:test'

import { nextPiece, oldPieces, speedFor } from '../src/tv/song-video-rules.js'

const pieces = Array.from({ length: 40 }, (_, i) => ({ startTime: i * 5, endTime: i * 5 + 5 }))

test('the video is loaded from the place of the sound, 30 seconds ahead', () => {
  assert.equal(nextPiece(pieces, new Set(), 0), 0)
  assert.equal(nextPiece(pieces, new Set(), 62), 12)
  assert.equal(nextPiece(pieces, new Set([12, 13]), 62), 14)
  assert.equal(nextPiece(pieces, new Set([12, 13, 14, 15, 16, 17, 18]), 62), -1)
  assert.equal(nextPiece(pieces, new Set([12, 13]), 10), 2, 'after a jump back')
  assert.equal(nextPiece(pieces, new Set(), 300), -1, 'the sound is longer than the picture')
})

test('what is far away goes', () => {
  assert.deepEqual(oldPieces(pieces, new Set([0, 5, 6, 12]), 62), [0, 5])
  assert.deepEqual(oldPieces(pieces, new Set([2, 13, 20]), 0), [13, 20])
})

test('the picture keeps up with the sound', () => {
  assert.equal(speedFor(10, 10.02), 1)
  assert.equal(speedFor(10.3, 10), 1.1)
  assert.equal(speedFor(10, 10.3), 0.9)
  assert.equal(speedFor(60, 10), null)
})
