import assert from 'node:assert/strict'
import { test } from 'node:test'

import { toMusicRows } from '../src/tv/lines.js'

test('a row of music with a page of its own ends with a card that opens it', () => {
  const songs = Array.from({ length: 3 }, (_, index) => ({ videoId: `song${index}`, picture: '' }))
  const rows = toMusicRows([{ title: 'Songs', items: songs, more: { id: 'x' } }, { title: 'Mixes', items: songs }], null, 'Show all')
  const last = rows.map(row => row.items.at(-1))

  assert.equal(JSON.stringify(last[0]).includes('Show all'), true)
  assert.equal(last[1].videoId, 'song2')
})

test('a long list without a title stands in lines of five', () => {
  const items = Array.from({ length: 12 }, (_, index) => ({ videoId: `song${index}`, picture: '' }))
  assert.deepEqual(toMusicRows([{ title: '', items }], 'next', '').map(row => row.items.length), [5, 5, 2])
})
