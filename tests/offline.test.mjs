import assert from 'node:assert/strict'
import { test } from 'node:test'

import { parseTvPage, parseTvRows } from '../src/renderer/helpers/api/tv-parser.js'
import { answer, source } from './offline/answers.mjs'

test('the made-up Home has the form that the app reads', () => {
  const first = parseTvPage(JSON.parse(answer(new URL('https://www.youtube.com/youtubei/v1/browse'), '{"browseId":"FEtopics_music"}').body))
  const second = parseTvPage(JSON.parse(answer(new URL('https://www.youtube.com/youtubei/v1/browse'), JSON.stringify({ continuation: first.continuation })).body))

  assert.equal(first.videos.length, 30)
  assert.equal(first.videos.filter(({ isShort }) => isShort).length, 15)
  assert.equal(new Set([...first.videos, ...second.videos].map(({ videoId }) => videoId)).size, 60)
})

test('the made-up Home of a TV has rows, and none of its paid videos is shown', () => {
  const { rows, continuation } = parseTvRows(JSON.parse(answer(new URL('https://www.youtube.com/youtubei/v1/browse'), '{"browseId":"default"}').body))

  assert.deepEqual(rows.map(({ kind, items }) => [kind, items.length]), [['video', 10], ['short', 10], ['video', 10]])
  assert.equal(continuation, 'default:2')
})

test('the parts of a made-up video', () => {
  const { url, index } = source('wide.mp4')
  const { status, body } = answer(new URL(url), '', `bytes=${index}`)

  assert.equal(status, 206)
  assert.equal(body.toString('latin1', 4, 8), 'sidx')
  assert.equal(body.readUInt32BE(0), body.length)
})

test('an unknown address gets nothing', () => {
  assert.equal(answer(new URL('https://www.youtube.com/watch?v=testvid0001')).status, 404)
})
