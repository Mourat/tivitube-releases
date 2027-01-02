import assert from 'node:assert/strict'
import { test } from 'node:test'

import { Innertube, YT } from 'youtubei.js'

import { parseTvPage, parseTvRows, parseTvSearch } from '../src/renderer/helpers/api/tv-parser.js'
import { toWatchPage } from '../src/renderer/helpers/api/tv-watch.js'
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
  assert.match(video.secondary_info.owner.author.best_thumbnail.url, /testvid0102/)
})

const askTv = (endpoint, body) => JSON.parse(answer(new URL(`https://www.youtube.com/youtubei/v1/${endpoint}`), JSON.stringify({ context: { client: { clientName: 'TVHTML5' } }, ...body })).body)

test('YouTube.js reads the page of a video that the account got', async () => {
  const { page, likes, next } = toWatchPage(askTv('next', { videoId: 'testvid0102' }))
  const video = new YT.VideoInfo([await innertube.actions.execute('/player', { videoId: 'testvid0102' }), { data: page }], innertube.actions, 'offline')

  assert.equal(likes, 714)
  assert.deepEqual(next, { videoId: 'testvid0502', title: 'Offered by YouTube', author: 'Test Channel' })
  assert.equal(video.primary_info.title.text, video.basic_info.title)
  assert.equal(video.primary_info.view_count.original_view_count, 102 * 1234)
  assert.equal(video.primary_info.published.text, 'Jan 1, 2026')
  assert.match(video.secondary_info.description.text, /^A description/)
  assert.match(video.secondary_info.owner.author.best_thumbnail.url, /testvid0102/)
  assert.equal(video.page[1].engagement_panels[0].header.contextual_info.text, '506')
  assert.equal(toWatchPage({}), null)
})

test('a search with the account leaves out the rows below the results', () => {
  const first = parseTvSearch(askTv('search', { query: 'x' }))
  assert.deepEqual(first.results[0], { type: 'channel', id: first.results[0].id, name: 'Found channel', thumbnail: '//yt3.ggpht.com/found' })
  assert.equal(first.results.length, 31)
  const second = parseTvSearch(askTv('search', { continuation: first.continuation }))
  assert.equal(second.results.length, 30)
  assert.equal(second.continuation, 'found3')
})

test('a video of two channels has a stack of pictures', async () => {
  const { owner } = (await loadVideo('testvid0103')).secondary_info

  assert.equal(owner.author.best_thumbnail, undefined)
  assert.equal(owner.avatar_stack.avatars.length, 2)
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
