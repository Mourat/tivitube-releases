import assert from 'node:assert/strict'
import { test } from 'node:test'

import { countTaps } from '../src/android/double-tap.js'

const run = (...taps) => { const count = countTaps(); return taps.map(([side, time]) => count(side, time)) }

test('a double tap seeks, and each tap after it once more', () => {
  assert.deepEqual(run([1, 0], [1, 200], [1, 700], [1, 1200]), [0, 1, 2, 3])
})

test('slow taps and taps at both sides are single ones', () => {
  assert.deepEqual(run([1, 0], [1, 400], [-1, 500], [1, 600]), [0, 0, 0, 0])
  assert.deepEqual(run([1, 0], [1, 200], [1, 1000], [1, 1200]), [0, 1, 0, 1])
})
