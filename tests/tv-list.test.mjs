import assert from 'node:assert/strict'
import { test } from 'node:test'

import { chooseForTv, dashList } from '../src/android/tv-list.js'

const picture = (itag, width, height, codec, bitrate) => ({ itag, width, height, bitrate, frameRate: 30, mimeType: `video/mp4; codecs="${codec}"` })
const sound = (itag, bitrate, rest) => ({ itag, bitrate, audioSampleRate: 44100, mimeType: 'audio/mp4; codecs="mp4a.40.2"', ...rest })
const formats = [
  picture(401, 3840, 2160, 'av01.0.13M.08', 13e6), picture(264, 2560, 1440, 'avc1.640032', 9e6), picture(136, 1280, 720, 'avc1.4d401f', 2e6), picture(137, 1920, 1080, 'avc1.640028', 4e6),
  sound(139, 48e3), sound(140, 128e3), sound(140, 129e3, { isAutoDubbed: true }), { itag: 251, bitrate: 160e3, mimeType: 'audio/webm; codecs="opus"' }
]

test('a TV gets H.264 up to 1080p and the original sound', () => {
  assert.deepEqual(chooseForTv(formats).map(({ itag, bitrate }) => [itag, bitrate]), [[140, 128e3], [137, 4e6]])
  assert.equal(chooseForTv(formats.slice(0, 1)), null)
})

test('4K comes in VP9, and only for a TV that may get it', () => {
  const vp9 = (itag, width, height, codec) => ({ itag, width, height, bitrate: 18e6, mimeType: `video/webm; codecs="${codec}"` })
  const more = [...formats, vp9(248, 1920, 1080, 'vp9'), vp9(271, 2560, 1440, 'vp9'), vp9(313, 3840, 2160, 'vp9'), vp9(337, 3840, 2160, 'vp09.02.51.10.01.09.16.09.00'), vp9(272, 7680, 4320, 'vp9')]
  assert.equal(chooseForTv(more, true)[1].itag, 313)
  assert.equal(chooseForTv(more)[1].itag, 137)
  assert.equal(chooseForTv([...formats, vp9(248, 1920, 1080, 'vp9')], true)[1].itag, 137)
})

test('the list names each piece without a gap', () => {
  const list = dashList('7', 12.5, chooseForTv(formats).map(format => ({ format, times: [0, 5.005, 10.01, 12.5] })))
  assert.match(list, /mediaPresentationDuration="PT12.5S"/)
  assert.match(list, /<S t="0" d="5005000"\/><S t="5005000" d="5005000"\/><S t="10010000" d="2490000"\/>/)
  assert.match(list, /media="7\/1\/\$Number\$"/)
  assert.match(list, /codecs="avc1.640028" bandwidth="4000000" width="1920" height="1080"/)
})
