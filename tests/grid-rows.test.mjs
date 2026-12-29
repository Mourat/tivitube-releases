import assert from 'node:assert/strict'
import { test } from 'node:test'

import { countInFullRows, feedWidth, shortColumns, videoColumns } from '../src/renderer/helpers/grid-rows.js'

test('counts the columns of a window', () => {
  assert.equal(videoColumns(200), 1)
  assert.equal(videoColumns(1400), 4)
  assert.equal(videoColumns(3300), 9)
  assert.equal(shortColumns(1400, 20), 6)
})

test('gives the rows of the site: 3 videos and 5 shorts in a window of 1536', () => {
  assert.equal(videoColumns(feedWidth(1536)), 3)
  assert.equal(shortColumns(feedWidth(1536), 20), 5)
  assert.equal(videoColumns(feedWidth(1311)), 3)
  assert.equal(videoColumns(feedWidth(1312)), 3)
  assert.equal(videoColumns(feedWidth(1920)), 4)
  assert.equal(videoColumns(feedWidth(600)), 1)
})

test('a few shorts fill a wide row, but two do not become huge', () => {
  assert.equal(shortColumns(3200, 8), 8)
  assert.equal(shortColumns(3200, 2), 13)
})

test('leaves out the row that is not full', () => {
  assert.equal(countInFullRows(41, 10), 40)
  assert.equal(countInFullRows(40, 10), 40)
  assert.equal(countInFullRows(6, 10), 6)
})
