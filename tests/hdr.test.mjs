import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const source = readFileSync(new URL('../src/renderer/helpers/player/hdr.js', import.meta.url), 'utf8')
const { chooseHdr } = await import(`data:text/javascript,${encodeURIComponent(source)}`)

const audio = { mimeType: 'audio/webm' }
const h264 = { mimeType: 'video/mp4' }
const vp9 = { mimeType: 'video/webm', colorTransferCharacteristics: 'BT709' }
const hlg = { mimeType: 'video/mp4', colorTransferCharacteristics: 'ARIB_STD_B67' }
const pq = { mimeType: 'video/webm', colorTransferCharacteristics: 'SMPTEST2084' }

test('HDR is only for an HDR screen', () => {
  assert.deepEqual(chooseHdr([hlg, audio, pq, vp9, h264], false), [audio, vp9, h264])
  assert.deepEqual(chooseHdr([hlg, audio, vp9], true), [hlg, audio, vp9])
})

test('a video with HDR only still has a picture', () => {
  assert.deepEqual(chooseHdr([hlg, audio], false), [hlg, audio])
})
