import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const source = readFileSync(new URL('../src/renderer/helpers/player/choose-formats.js', import.meta.url), 'utf8')
const { addChoice, chooseFormats } = await import(`data:text/javascript,${encodeURIComponent(source)}`)

const picture = (itag, width, height, codec, bitrate) => ({ itag, width, height, bitrate, mimeType: `video/mp4; codecs="${codec}"` })
const formats = [
  { itag: 140, isDrc: true, mimeType: 'audio/mp4' }, { itag: 140, mimeType: 'audio/mp4' }, { itag: 251, mimeType: 'audio/webm' },
  picture(401, 2160, 3840, 'av01.0.13M.08', 13600), picture(137, 1080, 1920, 'avc1.640028', 3000), picture(299, 1080, 1920, 'avc1.64002A', 5700),
  picture(303, 1080, 1920, 'vp9', 6000), picture(302, 720, 1280, 'vp09.00.40.08', 2600)
]
const played = addChoice(null, { width: 1080, height: 1920, videoCodec: 'avc1.64002A', originalAudioId: '140-1-' })

test('takes what the player would take: the best one of its codec within the quality', () => {
  const [audio, video] = chooseFormats(formats, 1080, played)
  assert.deepEqual([audio.itag, !!audio.isDrc, video.itag], [140, false, 299])
})

test('each size has a codec of its own', () => {
  assert.equal(chooseFormats(formats, 720, played), null)
  const both = addChoice(played, { width: 1280, height: 720, videoCodec: 'vp9', originalAudioId: '140-1-' })
  assert.equal(chooseFormats(formats, 720, both)[1].itag, 302)
  assert.equal(chooseFormats(formats, 1080, both)[1].itag, 299)
})

test('a wide film has the quality of its width', () => {
  const film = [formats[1], picture(136, 1280, 544, 'avc1.4d401f', 1500), picture(299, 1920, 818, 'avc1.64002A', 4000)]
  assert.equal(chooseFormats(film, 1080, played)[1].itag, 299)
  assert.equal(chooseFormats(film, 720, played), null)
})

test('knows nothing before the first video', () => {
  assert.equal(chooseFormats(formats, 1080, null), null)
  assert.equal(chooseFormats([], 1080, played), null)
})
