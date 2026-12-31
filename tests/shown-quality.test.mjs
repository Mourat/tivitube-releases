import assert from 'node:assert/strict'
import { test } from 'node:test'

import { qualityMark, qualityOf } from '../src/renderer/helpers/player/shown-quality.js'

const picture = (videoWidth, videoHeight) => ({ videoWidth, videoHeight })

test('names the quality of wide, upright, cropped and old pictures', () => {
  assert.equal(qualityOf(1920, 1080), 1080)
  assert.equal(qualityOf(1080, 1920), 1080)
  assert.equal(qualityOf(1920, 800), 1080)
  assert.equal(qualityOf(1440, 1080), 1080)
})

test('marks HD and more, also upright and a few lines off', () => {
  assert.deepEqual([[3840, 2160], [2560, 1440], [1906, 1072], [720, 1280], [854, 480], [0, 0]].map(size => qualityMark(picture(...size))), ['4K', '2K', 'HD', 'HD', '', ''])
})
