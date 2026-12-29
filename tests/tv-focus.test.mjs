import assert from 'node:assert/strict'
import test from 'node:test'

import { step } from '../src/tv/focus.js'

test('a row moves only to the sides and a column only up and down', () => {
  assert.equal(step('row', 0, 1, 3, 'right'), 2)
  assert.equal(step('row', 0, 2, 3, 'right'), -1)
  assert.equal(step('row', 0, 0, 3, 'left'), -1)
  assert.equal(step('row', 0, 1, 3, 'down'), -1)
  assert.equal(step('column', 0, 1, 3, 'up'), 0)
  assert.equal(step('column', 0, 1, 3, 'left'), -1)
})

test('a grid keeps its lines, and a short last line can still be reached', () => {
  // 0 1 2 / 3 4 5 / 6
  assert.equal(step('grid', 3, 2, 7, 'right'), -1)
  assert.equal(step('grid', 3, 3, 7, 'left'), -1)
  assert.equal(step('grid', 3, 5, 7, 'down'), 6)
  assert.equal(step('grid', 3, 6, 7, 'down'), -1)
  assert.equal(step('grid', 3, 4, 7, 'up'), 1)
  assert.ok(step('grid', 3, 1, 7, 'up') < 0)
})
