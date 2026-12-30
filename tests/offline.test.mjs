import assert from 'node:assert/strict'
import { test } from 'node:test'

import { Innertube, YT } from 'youtubei.js'

import { subscribersOf } from '../src/renderer/helpers/api/owner.js'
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
  assert.equal(answer(new URL('https://www.youtube.com/unknown')).status, 404)
})

/** YouTube.js with the made-up YouTube behind it */
const innertube = await Innertube.create({
  generate_session_locally: true,
  retrieve_player: false,
  retrieve_innertube_config: false,
  fetch: async (input, init) => {
    const request = new Request(input, init)
    const { status = 200, headers, body } = answer(new URL(request.url), await request.text())
    return new Response(body, { status, headers })
  }
})

async function loadVideo(videoId) {
  const answers = await Promise.all(['/player', '/next'].map(path => innertube.actions.execute(path, { videoId })))
  return new YT.VideoInfo(answers, innertube.actions, 'offline')
}

test('a made-up video has the form that YouTube.js reads', async () => {
  const video = await loadVideo('testvid0102')

  assert.equal(video.basic_info.title, video.primary_info.title.text)
  assert.equal(video.basic_info.duration, 60)
  assert.equal(video.streaming_data.adaptive_formats.length, 6)
  assert.equal(video.watch_next_feed.length, 30)
  assert.equal(subscribersOf(video.secondary_info.owner), '1.2M subscribers')
  assert.match(video.secondary_info.owner.author.best_thumbnail.url, /testvid0102/)
})

test('a video of two channels has a stack of pictures, and the subscribers in the list of its channels', async () => {
  const { owner } = (await loadVideo('testvid0103')).secondary_info

  assert.equal(owner.author.best_thumbnail, undefined)
  assert.equal(owner.avatar_stack.avatars.length, 2)
  assert.match(subscribersOf(owner), /5\.26K subscribers/)
  assert.equal(subscribersOf(undefined), '')
})

test('the made-up comments, their replies and the search', async () => {
  const comments = await innertube.getComments('testvid0102')
  assert.equal(comments.contents.length, 20)
  assert.equal(comments.contents[0].comment.author.name, '@user-1')
  assert.equal((await comments.getContinuation()).contents.length, 20)
  assert.equal((await comments.contents[0].getReplies()).replies.length, 3)

  const search = await innertube.search('anything')
  assert.equal(search.results.filter(({ type }) => type === 'Video').length, 30)
  assert.equal((await search.getContinuation()).results.filter(({ type }) => type === 'Video').length, 30)
})
