import assert from 'node:assert/strict'
import { test } from 'node:test'

import { arrangeFeed } from '../src/renderer/helpers/feed-order.js'

const list = (count) => Array.from({ length: count }, (_, index) => index)
const show = (blocks) => blocks.map(({ isShorts, items }) => `${isShorts ? 's' : 'v'}${items.length}`).join(' ')

test('places videos and shorts as the app of YouTube', () => {
  assert.equal(show(arrangeFeed({ videos: list(27), shorts: list(40) }, 0).blocks), 's4 v3 s1 v6 s4 v3 s4 v4 s1 v3 s4 v4 s4 v3 s1 v1')
})

test('goes on where the last page ended', () => {
  const waiting = { videos: list(5), shorts: list(5) }
  const { blocks, step } = arrangeFeed(waiting, 0)
  assert.equal(show(blocks), 's4 v3 s1 v2')
  waiting.videos.push(...list(5))
  waiting.shorts.push(...list(4))
  assert.equal(show(arrangeFeed(waiting, step).blocks), 'v4 s4 v1')
})

test('goes on with videos when there are too few shorts, and keeps these for later', () => {
  const waiting = { videos: list(10), shorts: list(3) }
  assert.equal(show(arrangeFeed(waiting, 0).blocks), 'v3 s1 v7')
  assert.equal(waiting.shorts.length, 2)
  assert.deepEqual(arrangeFeed({ videos: [], shorts: [] }, 0), { blocks: [], step: 1 })
})
