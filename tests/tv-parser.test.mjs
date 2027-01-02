import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

import { parseAddToPlaylist, parseFeedbackTokens, parseLikeStatus, parseNotInterested, parsePlaylistInfo, parseTvPage, parseTvRows } from '../src/renderer/helpers/api/tv-parser.js'
import { toEnglish } from '../src/renderer/helpers/api/to-english.js'

const tile = (onSelectCommand, title, lines, extra = {}) => ({
  tileRenderer: {
    onSelectCommand,
    metadata: {
      tileMetadataRenderer: {
        title: { simpleText: title },
        lines: lines.map(items => ({ lineRenderer: { items: items.map(simpleText => ({ lineItemRenderer: { text: { simpleText } } })) } }))
      }
    },
    ...extra
  }
})
const badge = (style, simpleText) => ({
  header: { tileHeaderRenderer: { thumbnailOverlays: [{ thumbnailOverlayTimeStatusRenderer: { style, text: { simpleText } } }] } }
})

test('reads a video', () => {
  const [video] = parseTvPage(tile({ watchEndpoint: { videoId: 'a' } }, 'Title', [['24 Hours', ' \u00A0 ', '1.2M', '3 years ago']], {
    ...badge('DEFAULT', '1:02:03'),
    onLongPressCommand: { showMenuCommand: { menu: { navigationEndpoint: { browseEndpoint: { browseId: 'UC1' } } } } }
  })).videos

  assert.deepEqual(video, {
    type: 'video',
    isShort: false,
    videoId: 'a',
    title: 'Title',
    author: '24 Hours',
    authorId: 'UC1',
    viewCount: 1200000,
    publishedText: '3 years ago',
    lengthSeconds: 3723,
    liveNow: false,
    isUpcoming: false,
    percentWatched: undefined
  })
})

test('reads the views as they are shown, and as they are spoken where the word is missing', () => {
  const views = (shown, label, language) => {
    const text = { ...typeof shown === 'string' ? { simpleText: shown } : { runs: shown.map(text => ({ text })) }, ...label && { accessibility: { accessibilityData: { label } } } }
    const data = tile({ watchEndpoint: { videoId: 'a' } }, 'Title', [['Author'], []])
    data.tileRenderer.metadata.tileMetadataRenderer.lines[1].lineRenderer.items.push({ lineItemRenderer: { text } })
    return parseTvPage(toEnglish(data, language)).videos[0].viewCount
  }

  assert.equal(views('358K views', '358 thousand views', 'en'), 358000)
  assert.equal(views('4.9M views', '4.9 million views', 'en'), 4900000)
  assert.equal(views('7,3 тыс. просмотров', '7,3 тысячи просмотров', 'ru'), 7300)
  assert.equal(views('85 тыс.', '85 тысяч просмотров', 'ru'), 85000)
  assert.equal(views(['Зрителей: ', '133'], '', 'ru'), 133)
})

test('reads what stands beside a playlist', () => {
  const line = (...texts) => ({ lineRenderer: { items: texts.map(text => ({ lineItemRenderer: { text } })) } })
  const entityMetadataRenderer = {
    title: { simpleText: 'Songs' },
    bylines: [line({ simpleText: 'Someone' }, { runs: [{ text: '1,182' }, { text: ' videos' }] }, { simpleText: '1B views' })]
  }
  assert.deepEqual(parsePlaylistInfo({ leftColumn: { entityMetadataRenderer } }), { title: 'Songs', thumbnail: '', videoCount: 1182 })
  assert.deepEqual(parsePlaylistInfo({}), { title: '', thumbnail: '', videoCount: undefined })
})

test('tells shorts, playlists and channels apart', () => {
  const page = parseTvPage([
    tile({ reelWatchEndpoint: { videoId: 's' } }, 'Short', [['5K views']]),
    tile({ browseEndpoint: { browseId: 'VLPL1' } }, 'List', [['Someone', '12 videos']], { contentType: 'TILE_CONTENT_TYPE_PLAYLIST' }),
    { tabRenderer: { title: 'All', endpoint: { browseEndpoint: { browseId: 'FEsubscriptions' } } } },
    { tabRenderer: { title: 'Channel', endpoint: { browseEndpoint: { browseId: 'UC2' } }, thumbnail: { thumbnails: [{ url: 'x' }] } } }
  ])

  assert.equal(page.videos.length, 1)
  assert.equal(page.videos[0].isShort, true)
  assert.equal(page.videos[0].author, '')
  assert.equal(page.videos[0].viewCount, 5000)
  assert.deepEqual(page.playlists, [{ type: 'playlist', playlistId: 'PL1', title: 'List', thumbnail: '', channelName: 'Someone', videoCount: 12 }])
  assert.deepEqual(page.channels, [{ id: 'UC2', name: 'Channel', thumbnail: 'x' }])
})

test('prefers the next part of the page to that of a shelf', () => {
  const next = continuation => ({ continuations: [{ nextContinuationData: { continuation } }] })

  assert.equal(parseTvPage({ list: { contents: [{ shelfRenderer: next('row') }], deep: { deeper: next('page') } } }).continuation, 'page')
  assert.equal(parseTvPage({ list: { contents: [{ shelfRenderer: next('row') }] } }).continuation, 'row')
  assert.equal(parseTvPage({}).continuation, null)
})

test('reads a page as YouTube sends it', () => {
  const { videos, continuation } = parseTvPage(JSON.parse(readFileSync(new URL('data/tv-live.json', import.meta.url), 'utf-8')))

  assert.ok(videos.length >= 6)
  assert.ok(videos.some(video => video.liveNow) && videos.some(video => video.isUpcoming))
  assert.ok(videos.every(video => video.title && video.author && video.authorId))
  assert.ok(continuation)
})

test('reads the like', () => {
  assert.equal(parseLikeStatus({ a: [{ likeButtonRenderer: { likeStatus: 'LIKE' } }] }), 'LIKE')
  // The description comes first and holds what a press would set
  assert.equal(parseLikeStatus({
    engagementPanels: [{ defaultButtonViewModel: { likeStatusEntity: { likeStatus: 'LIKE' } } }],
    transportControls: { likeButtonRenderer: { likeStatus: 'INDIFFERENT' } }
  }), 'INDIFFERENT')
})

test('reads which playlists have the video', () => {
  const option = (playlistId, containsSelectedVideos) => ({ playlistAddToOptionRenderer: { playlistId, title: { simpleText: playlistId }, containsSelectedVideos } })
  const data = { contents: [{ addToPlaylistRenderer: { playlists: [option('WL', 'ALL'), option('PL1', 'NONE')] } }] }

  assert.deepEqual(parseAddToPlaylist(data), [{ playlistId: 'WL', title: 'WL', added: true }, { playlistId: 'PL1', title: 'PL1', added: false }])
})

test('finds what YouTube needs for "Not interested" and "Don\'t recommend channel"', () => {
  const command = token => ({ commandExecutorCommand: { commands: [{ signalAction: {} }, { feedbackEndpoint: { feedbackToken: token } }] } })
  const links = [['CAPTIONS'], ['NOT_INTERESTED', 'x'], ['FLAG', 'y']]
    .map(([iconType, token]) => ({ compactLinkRenderer: { icon: { iconType }, serviceEndpoint: token && command(token) } }))
  assert.equal(parseNotInterested({ overlay: { items: links } }), 'x')
  assert.equal(parseNotInterested({ overlay: { items: [links[0]] } }), undefined)

  const menu = (...items) => ({ onLongPressCommand: { showMenuCommand: { menu: { menuRenderer: { items: items.map(([text, token]) => ({ menuServiceItemRenderer: { text: { runs: [{ text }] }, command: command(token) } })) } } } } })
  assert.deepEqual(parseFeedbackTokens([
    tile({ reelWatchEndpoint: { videoId: 'a' } }, 'A', [], menu(['Not interested', '1'], ["Don't recommend channel", '2'])),
    tile({ reelWatchEndpoint: { videoId: 'b' } }, 'B', [], menu(['Not interested', '3'])),
    tile({ reelWatchEndpoint: { videoId: 'c' } }, 'C', []),
    tile({ watchEndpoint: { videoId: 'd' } }, 'D', [], menu(['Not interested', '4']))
  ]), [
    { videoId: 'a', notInterested: '1', channel: '2' },
    { videoId: 'b', notInterested: '3', channel: undefined },
    { videoId: 'd', notInterested: '4', channel: undefined }
  ])
})

const paidTile = (videoId, badge) => ({ tileRenderer: {
  onSelectCommand: { watchEndpoint: { videoId } },
  metadata: { tileMetadataRenderer: {
    title: { simpleText: videoId },
    lines: [{ lineRenderer: { items: [{ lineItemRenderer: { badge: badge && { metadataBadgeRenderer: badge } } }] } }]
  } }
} })

test('leaves out the videos that play only for members, with Premium or for money', () => {
  const items = [
    paidTile('free'),
    paidTile('sharp', { style: 'BADGE_STYLE_TYPE_SIMPLE', label: '4K' }),
    paidTile('rent', { style: 'BADGE_STYLE_TYPE_YPC', label: 'Buy or rent' }),
    paidTile('members', { style: 'BADGE_STYLE_TYPE_MEMBERS_ONLY', label: 'Members only' }),
    paidTile('channel', { style: 'BADGE_STYLE_TYPE_SIMPLE', icon: { iconType: 'LOCK_FILL' }, label: 'Paramount+ Global' })
  ]
  assert.deepEqual(parseTvPage({ items }).videos.map(({ videoId }) => videoId), ['free', 'sharp'])
})

test('keeps the rows of a page with their titles and next parts', () => {
  const shelf = (title, items, token) => ({ shelfRenderer: {
    headerRenderer: { shelfHeaderRenderer: { avatarLockup: { avatarLockupRenderer: { title: { runs: [{ text: title }] } } } } },
    content: { horizontalListRenderer: { items, continuations: token && [{ nextContinuationData: { continuation: token } }] } }
  } })
  const { rows, continuation } = parseTvRows({ sectionListRenderer: {
    contents: [
      shelf('Recommended', [paidTile('a')], 'row'),
      shelf('Only with YouTube Premium', [paidTile('b')]),
      shelf('Films', [paidTile('c', { style: 'BADGE_STYLE_TYPE_YPC' })])
    ],
    continuations: [{ nextContinuationData: { continuation: 'page' } }]
  } })
  assert.deepEqual(rows.map(({ title, kind, continuation: next }) => [title, kind, next]), [['Recommended', 'video', 'row']])
  assert.equal(continuation, 'page')
})
