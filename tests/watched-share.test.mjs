import assert from 'node:assert/strict'
import { test } from 'node:test'

import { getWatchedShare } from '../src/renderer/helpers/player/watched-share.js'

const video = (duration, ...ranges) => ({ duration, played: { length: ranges.length, start: i => ranges[i][0], end: i => ranges[i][1] } })

test('only the parts that were played count', () => {
  assert.equal(getWatchedShare('a', video(100, [0, 20])), 0.2)
  assert.equal(getWatchedShare('a', video(100, [0, 20], [90, 100])), 0.3)
})

test('a new player of the same video goes on, another video starts anew', () => {
  assert.equal(getWatchedShare('a', video(100, [15, 50])), 0.6)
  assert.equal(getWatchedShare('b', video(100, [0, 10])), 0.1)
})

test('a stream has no share', () => {
  assert.equal(getWatchedShare('c', video(Infinity, [0, 500])), 0)
  assert.equal(getWatchedShare('c', video(NaN)), 0)
})
