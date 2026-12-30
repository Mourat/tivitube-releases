import assert from 'node:assert/strict'
import { test } from 'node:test'

import { chooseFormat, filesOf, findOrphans, isMusicTitle, mayLoad, nextItem, savedList, wantedSongs, withMark, withoutMark } from '../src/android/offline/rules.js'

const item = (kind, id, state) => ({ kind, id, state })

test('a video goes before the songs, and only one that waits', () => {
  const items = [item('video', 'a', 'done'), item('song', 'b', 'waiting'), item('video', 'c', 'failed'), item('video', 'd', 'waiting')]
  assert.equal(nextItem(items).id, 'd')
  assert.equal(nextItem(items.slice(0, 3)).id, 'b')
  assert.equal(nextItem([]), undefined)
})

test('files that nothing ready needs are found', () => {
  const [kept, broken] = [item('song', 'a', 'done'), item('song', 'b', 'waiting')]
  assert.deepEqual(findOrphans([...filesOf(kept), ...filesOf(broken)], [kept, broken]), filesOf(broken))
  // The same video is kept once as a video and once as a song
  assert.equal(filesOf(item('video', 'a')).some(file => filesOf(kept).includes(file)), false)
})

test('mobile internet only with the consent of the user', () => {
  assert.equal(mayLoad({ online: true, metered: false }, false), true)
  assert.equal(mayLoad({ online: true, metered: true }, false), false)
  assert.equal(mayLoad({ online: true, metered: true }, true), true)
  assert.equal(mayLoad({ online: false, metered: false }, true), false)
})

test('the quality is never above the wish, except when there is nothing else', () => {
  const wide = [1080, 720, 360].map(height => ({ height, width: height * 16 / 9 }))
  assert.equal(chooseFormat(wide, 720).height, 720)
  assert.equal(chooseFormat(wide, 480).height, 360)
  assert.equal(chooseFormat(wide, 144).height, 360)
  assert.equal(chooseFormat([{ width: 720, height: 1280 }], 720).height, 1280)
})

test('a song that two lists need is wanted once', () => {
  const songs = ['a', 'b'].map(videoId => ({ videoId }))
  assert.deepEqual([...wantedSongs([{ isOffline: true, songs }, { isOffline: true, songs: songs.slice(1) }, { isOffline: false, songs: [{ videoId: 'c' }] }]).keys()], ['a', 'b'])
})

test('the mark is put before the name and taken away', () => {
  assert.equal(withMark(' Дорога '), '♪ Дорога')
  assert.equal(isMusicTitle(withMark('x')), true)
  assert.equal(isMusicTitle('Music ♪'), false)
  assert.equal(withoutMark('♪Дорога'), 'Дорога')
  assert.equal(withoutMark('Видео'), 'Видео')
})

test('the list names both files with their places', () => {
  const list = savedList(60.5, [
    { mimeType: 'video/mp4; codecs="avc1.64001f"', bitrate: 1000.4, width: 1280, height: 720, frameRate: 30, init: '0-739', index: '740-1200', address: 'https://x/v.mp4' },
    { mimeType: 'audio/mp4; codecs="mp4a.40.2"', bitrate: 128000, init: '0-631', index: '632-900', address: 'https://x/s.mp4' }
  ])
  assert.match(list, /PT60\.5S/)
  assert.match(list, /codecs="avc1\.64001f" bandwidth="1000" width="1280"/)
  assert.match(list, /<BaseURL>https:\/\/x\/s\.mp4<\/BaseURL>\s*<SegmentBase indexRange="632-900"><Initialization range="0-631"\/>/)
})

test('the voice of a saved video', async () => {
  const { fetchVoice, needsVoice } = await import('../src/android/offline/voice.js')
  const item = { id: 'a', kind: 'video', state: 'done', voice: 'live', duration: 60.1, extras: ['picture'] }
  assert.equal(needsVoice(item), true)
  assert.equal(needsVoice({ ...item, voice: 'off' }), false)
  assert.equal(needsVoice({ ...item, extras: ['voice'] }), false)
  assert.equal(needsVoice({ ...item, extras: ['voice'], voiceState: 'waiting' }), true, 'the live ones are still to come')
  assert.equal(needsVoice({ ...item, voiceState: 'failed' }), false)

  const run = async (answers, changes) => {
    const log = []
    const result = await fetchVoice({ ...item, ...changes }, {
      translate: async () => answers.shift(),
      order: async ({ audio }) => { log.push(audio ? 'order with sound' : 'order') },
      getSound: async () => new Uint8Array(1),
      keep: async (url) => { log.push(url) }
    })
    return [result, ...log]
  }
  assert.deepEqual(await run([{ url: 'live', isLive: true }]), ['ready', 'live'])
  assert.deepEqual(await run([{ canOrder: true }, { url: 'live', isLive: true }]), ['ready', 'order with sound', 'live'])
  assert.deepEqual(await run([{ url: 'plain', isLater: true }, { url: 'live', isLive: true }]), ['ready', 'plain', 'order', 'live'])
  assert.deepEqual(await run([{ url: 'plain', canOrder: true }, { url: 'plain' }]), ['ready', 'plain', 'order with sound'])
  assert.deepEqual(await run([{ canOrder: true }, { hasFailed: true }]), ['failed', 'order with sound'])
  assert.deepEqual(await run([{ url: 'x', language: 'ru' }]), ['same'])
  assert.deepEqual(await run([{ url: 'x', language: 'ru' }], { voiceTo: 'kk' }), ['ready', 'x'], 'a Russian video in Kazakh')
})

test('the subtitles of a saved video', async () => {
  const { chooseCaptions, readCues, toVtt } = await import('../src/android/offline/captions.js')
  const track = (language, kind) => ({ base_url: `https://x/t?lang=${language}&kind=${kind}`, name: { text: language }, language_code: language, kind })
  const translations = ['de', 'ru'].map(code => ({ language_code: code, language_name: { text: code } }))
  const choose = (tracks, locale = 'ru') => chooseCaptions({ caption_tracks: tracks, translation_languages: translations }, locale)
    .map(({ url, language }) => [language, new URL(url).searchParams.get('kind'), new URL(url).searchParams.get('tlang')])

  assert.deepEqual(choose([track('de', ''), track('en', 'asr')]), [['ru', 'asr', 'ru'], ['en', 'asr', null]], 'translated from the language of the video')
  assert.deepEqual(choose([track('en', 'asr'), track('en-GB', ''), track('ru', '')]), [['ru', '', null], ['en-GB', '', null]], 'those of a person first')
  assert.deepEqual(choose([track('ru', 'asr')]), [['ru', 'asr', null]], 'a Russian video needs one')
  assert.deepEqual(choose([track('en', 'asr')], 'xx'), [['en', 'asr', null]])
  assert.deepEqual(chooseCaptions(undefined, 'ru'), [])

  const srt = '1\r\n00:00:01,000 --> 00:00:05,000\r\nOne <i>two</i>\r\n\r\n2\r\n00:00:03,500 --> 01:00:06,000\r\nA &lt;b&gt; &amp; c\r\nd\r\n\r\n3\r\n01:00:07,000 --> 01:00:08,000\r\n \r\n'
  const cues = readCues(srt)
  assert.deepEqual(cues, [[1000, 3500, 'One two'], [3500, 3606000, 'A <b> & c\nd']])
  assert.deepEqual(readCues(toVtt(cues)), cues)
  assert.deepEqual(readCues('WEBVTT\nKind: captions\n\n00:01.000 --> 00:02.000 align:start\nx'), [[1000, 2000, 'x']])
})
