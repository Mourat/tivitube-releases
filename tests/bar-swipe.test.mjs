import assert from 'node:assert/strict'
import { test } from 'node:test'

import { swipedTo } from '../src/android/bar-swipe.js'

test('a swipe moves a long video as far as one of two minutes', () => {
  assert.equal(swipedTo({ value: 1000, min: 0, max: 3600 }, 0.25), 1030)
  assert.equal(swipedTo({ value: 1000, min: 0, max: 3600 }, -0.5), 940)
})

test('a short video moves with its own length', () => {
  assert.equal(swipedTo({ value: 10, min: 0, max: 40 }, 0.25), 20)
})

test('it stops at both ends, also of a live video that begins later', () => {
  assert.equal(swipedTo({ value: 3590, min: 0, max: 3600 }, 1), 3600)
  assert.equal(swipedTo({ value: 505, min: 500, max: 900 }, -1), 500)
})
