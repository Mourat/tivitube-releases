import assert from 'node:assert/strict'
import test from 'node:test'

import { chooseNext, noteOpened } from '../src/tv/next-video.js'

const list = [{ videoId: 'live', liveNow: true }, { videoId: 'short', isShort: true }, { videoId: 'a' }, { videoId: 'c', title: 'C' }]

test('The video that YouTube names plays next, else the first recommended one', () => {
  assert.equal(chooseNext({ videoId: 'c' }, list).title, 'C')
  assert.equal(chooseNext({ videoId: 'x' }, list).videoId, 'x')
  assert.equal(chooseNext(null, list).videoId, 'a')
  assert.equal(chooseNext(null, []), undefined)
})

test('A video that was open already comes only when there is no new one', () => {
  noteOpened('c')
  assert.equal(chooseNext({ videoId: 'c' }, list).videoId, 'a')
  noteOpened('a')
  assert.equal(chooseNext({ videoId: 'c' }, list).videoId, 'c')
})
