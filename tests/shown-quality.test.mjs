import assert from 'node:assert/strict'
import { test } from 'node:test'

import { differentQuality, qualityMark, qualityOf } from '../src/renderer/helpers/player/shown-quality.js'

const picture = (videoWidth, videoHeight) => ({ videoWidth, videoHeight })

test('names the quality of wide, upright, cropped and old pictures', () => {
  assert.equal(qualityOf(1920, 1080), 1080)
  assert.equal(qualityOf(1080, 1920), 1080)
  assert.equal(qualityOf(1920, 800), 1080)
  assert.equal(qualityOf(1440, 1080), 1080)
})

test('tells the quality only when the picture has another one', () => {
  assert.equal(differentQuality(picture(640, 360), { width: 1920, height: 1080 }), '360p')
  assert.equal(differentQuality(picture(1920, 1080), { width: 640, height: 360 }), '1080p')
  assert.equal(differentQuality(picture(1920, 1080), { width: 1920, height: 1080 }), '')
  assert.equal(differentQuality(picture(1906, 1072), { width: 1920, height: 1080 }), '')
})

test('says nothing before the first picture, and always without a chosen quality', () => {
  assert.equal(differentQuality(picture(0, 0), { width: 1920, height: 1080 }), '')
  assert.equal(differentQuality(picture(640, 360), undefined), '360p')
})

test('marks HD and more, also upright and a few lines off', () => {
  assert.deepEqual([[3840, 2160], [2560, 1440], [1906, 1072], [720, 1280], [854, 480], [0, 0]].map(size => qualityMark(picture(...size))), ['4K', '2K', 'HD', 'HD', '', ''])
})
