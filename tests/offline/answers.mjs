import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'

import { musicPage, musicQueue, musicSearch } from './music.mjs'

const PAGE = 30
/** The form of the real one: id, time, country */
const VISITOR_DATA = encodeURIComponent(Buffer.from('\n\x0babcdefghijk(\x012\x0a\n\x02FR\x12\x04\x1a\x00 \x20').toString('base64url'))
const TITLES = [
  'A short title',
  'A title of a usual length that takes two lines on a card',
  'A very long title that goes on and on, does not fit into two lines on any card and has to be cut with three dots somewhere here',
  'Название на русском языке с длинными словами: достопримечательности'
]
const AUTHORS = ['Test Channel', 'A channel with quite a long name', 'Тестовый канал']
const channelId = number => `UCtesttesttesttesttest${String(number % 12).padStart(2, '0')}`
const TEXTS = ['Nice!', 'A comment that is long enough to take a second line in the panel of a short.', 'First line<br>Second line<br><br>After an empty line', 'Комментарий на русском']

const files = Object.fromEntries(['wide.mp4', 'upright.mp4', 'sound.m4a', 'four-k.webm'].map(name => {
  return [name, readFileSync(new URL(`media/${name}`, import.meta.url))]
}))

/** Videos whose sound came, with the number of questions after it */
const translations = new Map()

/** Wants the sound first, then is ready at the second question. A video with a 9 at the end fails */
function yandex(pathname, body) {
  if (pathname === '/session/create') { return Buffer.from('0a036b657910e807', 'hex') }

  const videoId = body.match(/youtu\.be\/([\w-]{11})/)[1]
  if (pathname.endsWith('/audio')) {
    translations.set(videoId, 0)
    return Buffer.from('0802', 'hex')
  }
  const id = Buffer.from(`:\v${videoId}`)
  // A video with a 5 at the end has a translation already
  if (videoId.endsWith('5')) { translations.set(videoId, 1) }
  if (!translations.has(videoId)) { return Buffer.concat([Buffer.from('20062824', 'hex'), id]) }

  const questions = translations.get(videoId) + 1
  translations.set(videoId, questions)
  if (questions < 2) { return Buffer.concat([Buffer.from('20022805', 'hex'), id]) }
  if (videoId.endsWith('9')) { return Buffer.concat([Buffer.from('2000', 'hex'), id]) }
  const voice = Buffer.from('https://media.test/sound.m4a')
  return Buffer.concat([Buffer.from([0x0a, voice.length]), voice, Buffer.from('2001', 'hex')])
}

/**
 * @param {URL} url
 * @param {string} [body]
 * @param {string} [range] the header
 * @returns {{status?: number, headers?: Record<string, string>, body?: string | Buffer}}
 */
export function answer(url, body, range) {
  const { hostname, pathname, searchParams } = url
  const [, , , resource, id] = pathname.split('/')

  // With Invidious the app asks its server for the pictures too
  if (/^(?:i\d?\.ytimg|yt3\.ggpht)\.com$/.test(hostname) || /^\/(?:vi|ggpht)\//.test(pathname)) { return picture(pathname) }
  // A video with a 7 at the end is refused, as from an address that Yandex does not like
  if (hostname === 'api.browser.yandex.ru' && /youtu\.be\/[\w-]{10}7/.test(body)) { return { status: 402 } }
  if (hostname === 'api.browser.yandex.ru') { return { body: yandex(pathname, body) } }
  // The sign-in to Yandex: a code with a 0 is wrong
  if (hostname === 'oauth.yandex.ru') { return /code=\w*0/.test(body) ? { status: 400, ...json({ error: 'bad_verification_code' }) } : json({ access_token: 'offline', expires_in: 3600 }) }
  if (hostname === 'login.yandex.ru') { return json({ login: 'offline-tester' }) }
  if (hostname === 'media.test') { return media(files[pathname.slice(1)], range) }

  if (hostname === 'www.youtube.com') {
    // The sign-in: it gives a code and then waits for ever
    if (pathname === '/tv') { return { body: '<script id="base-js" src="/tv.js"></script>' } }
    if (pathname === '/tv.js') { return { body: 'clientId:"offline",secret:"offline"' } }
    if (pathname === '/o/oauth2/device/code') {
      return json({ device_code: 'offline', user_code: 'TEST-CODE', verification_url: 'https://www.google.com/device', interval: 5, expires_in: 1800 })
    }
    if (pathname === '/o/oauth2/token') { return json({ error: 'authorization_pending' }) }
    // The only three that YouTube has. Any other name is a 404
    if (/\/like\/(?:like|dislike|removelike)$/.test(pathname)) { return json({}) }
    if (pathname.endsWith('/reel_watch_sequence')) {
      const { continuation, context } = JSON.parse(body)
      return json(context.client.clientName === 'WEB' ? sequence(continuation) : accountSequence(continuation))
    }
    if (pathname.endsWith('/reel_item_watch')) { return json(shortMenu(JSON.parse(body).playerRequest.videoId)) }
    if (pathname.endsWith('/get_add_to_playlist')) {
      const [videoId] = JSON.parse(body).videoIds
      const option = ([playlistId, videos]) => ({ playlistAddToOptionRenderer: {
        playlistId, title: { simpleText: titleOfList(playlistId) }, containsSelectedVideos: videos.has(videoId) ? 'ALL' : 'NONE'
      } })
      return json({ contents: [{ addToPlaylistRenderer: { playlists: [...PLAYLISTS].map(option) } }] })
    }
    if (pathname.endsWith('/playlist/create')) {
      const { title, videoIds, privacyStatus, context } = JSON.parse(body)
      // The real one takes the token of a TV sign-in only from this client
      if (context.client.clientName !== 'TVHTML5_SIMPLY_EMBEDDED_PLAYER') { return { status: 400 } }
      const id = `PLnew${PLAYLISTS.size}`
      console.log('new playlist', id, title, privacyStatus)
      PLAYLISTS.set(id, new Set(videoIds))
      TITLES_OF_LISTS.set(id, title)
      return json({ playlistId: id })
    }
    if (pathname.endsWith('/edit_playlist')) {
      const { playlistId, actions: [{ addedVideoId, removedVideoId }] } = JSON.parse(body)
      console.log('playlist', playlistId, addedVideoId ? `+${addedVideoId}` : `-${removedVideoId}`)
      if (addedVideoId) { PLAYLISTS.get(playlistId).add(addedVideoId) } else { PLAYLISTS.get(playlistId).delete(removedVideoId) }
      return json({ status: 'STATUS_SUCCEEDED' })
    }
    if (/\/(?:browse|search|next)$/.test(pathname) && JSON.parse(body).context?.client?.clientName === 'WEB_REMIX') {
      const request = JSON.parse(body)
      return json({ browse: musicPage, search: musicSearch, next: musicQueue }[pathname.split('/').at(-1)](request))
    }
    if (pathname.endsWith('/feedback')) {
      console.log('feedback', JSON.parse(body).feedbackTokens.join())
      return json({ feedbackResponses: [{ isProcessed: true }] })
    }
    if (pathname.endsWith('/browse')) {
      const request = JSON.parse(body)
      if (request.browseId?.startsWith('UC')) {
        return json({ ...tvChannel(request.browseId), metadata: { channelMetadataRenderer: { avatar: { thumbnails: [{ url: `https://yt3.ggpht.com/${request.browseId}=s48` }] } } } })
      }
      return json(tvPage(request))
    }
    if (pathname.endsWith('/next')) { return json(tvPage({})) }
    if (pathname.includes('/comment/')) { return json(writtenComment(pathname, JSON.parse(body))) }
  }

  // The second third of every video is a sponsor
  if (hostname.endsWith('.ajay.app')) {
    const segments = [...Array(40).keys()].map(index => ({ videoID: videoId(index + 1), segments: [
      { UUID: `sponsor-${index}`, category: 'sponsor', actionType: 'skip', segment: [20, 30], videoDuration: 60, locked: 0, votes: 1, description: '' }
    ] }))
    return json(pathname.includes('skipSegments') ? segments : [])
  }

  if (hostname === 'api.github.com') { return json(release()) }
  if (hostname === 'github.com' && updateFile) { return { body: readFileSync(updateFile) } }

  if (hostname === 'offline.test') {
    if (resource === 'videos') { return json(process.env.OFFLINE_REFUSED ? { error: 'YouTube refused' } : videoPage(id)) }
    if (resource === 'captions') { return { headers: { 'Content-Type': 'text/vtt' }, body: captions(searchParams.get('lang')) } }
    if (resource === 'comments') { return json(comments(searchParams.get('continuation'))) }
    if (resource === 'search' && id !== 'suggestions') { return json(numbers(Number(searchParams.get('page')) || 1).map(video)) }
  }

  return { status: 404 }
}

const updateFile = process.env.OFFLINE_UPDATE

function release() {
  if (!updateFile) { return { tag_name: 'v0.0.0', assets: [] } }

  const digest = `sha256:${createHash('sha256').update(readFileSync(updateFile)).digest('hex')}`
  return { tag_name: 'v99.0.0', assets: [{ name: basename(updateFile), digest, browser_download_url: 'https://github.com/update' }] }
}

function json(data) {
  return { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }
}

/** @param {number} page from 1 */
function numbers(page) {
  return Array.from({ length: PAGE }, (_, index) => (page - 1) * PAGE + index + 1)
}

/** Ids of YouTube have 11 characters, these end with the number of the video */
const videoId = number => `testvid${String(number).padStart(4, '0')}`
const shortId = number => `testsho${String(number).padStart(4, '0')}`
/** YouTube puts ads between the shorts, and the app must leave them out */
const AD = { command: { reelWatchEndpoint: { videoId: 'testshoAdAd', adClientParams: { isAd: true } } } }
/** Those of the made-up account, with their videos */
const PLAYLISTS = new Map(['WL', 'PLtest1', 'PLtest2'].map(id => [id, new Set()]))
/** Of those that the app has made */
const TITLES_OF_LISTS = new Map()
const titleOfList = id => TITLES_OF_LISTS.get(id) ?? `Playlist ${id}`

const pick = (list, number) => list[number % list.length]

// --- YouTube's TV app: Home and the topics

function tvPage({ browseId = '', continuation = `${browseId}:1` }) {
  const [topic, page] = continuation.split(':')

  if (topic === 'FEplaylist_aggregation') {
    return { items: [...PLAYLISTS.keys()].map(id => ({ tileRenderer: {
      contentType: 'TILE_CONTENT_TYPE_PLAYLIST',
      onSelectCommand: { browseEndpoint: { browseId: `VL${id}` } },
      metadata: { tileMetadataRenderer: { title: { simpleText: titleOfList(id) } } }
    } })) }
  }

  if (TITLES_OF_LISTS.has(topic.slice(2))) {
    const id = topic.slice(2)
    return {
      entityMetadataRenderer: { title: { simpleText: titleOfList(id) } },
      items: [...PLAYLISTS.get(id)].map((videoId, index) => {
        const { tileRenderer } = tile(index + 1, false)
        return { tileRenderer: { ...tileRenderer, onSelectCommand: { watchEndpoint: { videoId } } } }
      })
    }
  }

  if (topic.startsWith('VL')) {
    return {
      ...page === '1' && { entityMetadataRenderer: {
        title: { simpleText: `Playlist ${topic.slice(2)}` },
        bylines: [{ lineRenderer: { items: [{ lineItemRenderer: { text: { runs: [{ text: '40' }, { text: ' videos' }] } } }] } }]
      } },
      items: numbers(Number(page)).map(number => tile(100 + number, false)),
      ...page === '1' && { continuations: [{ nextContinuationData: { continuation: `${topic}:2` } }] }
    }
  }

  if (topic === 'default' || topic === 'row') { return tvRows(topic, page) }

  // Every topic has videos of its own
  const first = 1000 * ([...topic].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 9)

  return {
    responseContext: { visitorData: VISITOR_DATA },
    items: numbers(Number(page)).map(number => tile(first + number, number % 2 === 0)),
    tabs: browseId === 'FEsubscriptions' ? numbers(1).slice(0, 12).map(channelTab) : [],
    continuations: [{ nextContinuationData: { continuation: `${topic}:${Number(page) + 1}` } }]
  }
}

const shelf = (title, items, continuation) => ({ shelfRenderer: {
  headerRenderer: { shelfHeaderRenderer: { avatarLockup: { avatarLockupRenderer: { title: { runs: [{ text: title }] } } } } },
  content: { horizontalListRenderer: { items, ...continuation && { continuations: [{ nextContinuationData: { continuation } }] } } }
} })

/** Home as a TV gets it: rows that go on to the right, and a page that goes on down */
function tvRows(topic, page) {
  const first = Number(page.split('-')[0]) * 100
  const ten = numbers(1).slice(0, 10)
  const videos = ten.map(number => tile(first + number, false))
  if (topic === 'row') { return { continuationContents: { horizontalListContinuation: { items: videos } } } }

  // What costs money must not be shown
  videos.splice(1, 0, paidTile(first + 51, 'BADGE_STYLE_TYPE_YPC', 'Buy or rent'), paidTile(first + 52, 'BADGE_STYLE_TYPE_MEMBERS_ONLY', 'Members only'))
  const contents = [
    shelf(page === '1' ? 'Recommended' : `Row ${page}`, videos, `row:${page}1`),
    shelf('Shorts', ten.map(number => tile(first + number, true))),
    shelf('Continue watching', ten.map(number => tile(first + 20 + number, false)))
  ]
  return { contents: { sectionListRenderer: { contents, continuations: [{ nextContinuationData: { continuation: `default:${Number(page) + 1}` } }] } } }
}

function paidTile(number, style, label) {
  const { tileRenderer } = tile(number, false)
  tileRenderer.metadata.tileMetadataRenderer.lines.push({ lineRenderer: { items: [{ lineItemRenderer: { badge: { metadataBadgeRenderer: { style, label } } } }] } })
  return { tileRenderer }
}

function tvChannel(id) {
  const number = Number(id.slice(-2))
  return {
    header: { channelHeaderRenderer: { title: { simpleText: pick(AUTHORS, number) }, subtitle: { lineRenderer: { items: [{ lineItemRenderer: { text: { simpleText: '@test • 1.2M subscribers' } } }] } }, avatar: { thumbnails: [{ url: `https://yt3.ggpht.com/${id}=s88` }] } } },
    contents: { sectionListRenderer: { contents: [
      shelf('Videos', numbers(1).slice(0, 12).map(index => tile(700 + index, false))),
      shelf('Shorts', numbers(1).slice(0, 12).map(index => tile(700 + index, true)))
    ] } }
  }
}

function channelTab(number) {
  return {
    tabRenderer: {
      title: pick(AUTHORS, number),
      endpoint: { browseEndpoint: { browseId: channelId(number) } },
      thumbnail: { thumbnails: [{ url: `https://yt3.ggpht.com/${channelId(number)}=s88` }] }
    }
  }
}

function tile(number, isShort) {
  const line = (...texts) => ({ lineRenderer: { items: texts.map(text => ({ lineItemRenderer: { text: { simpleText: text } } })) } })

  return {
    tileRenderer: {
      onLongPressCommand: { browseEndpoint: { browseId: channelId(number) }, showMenuCommand: { menu: { menuRenderer: { items: [{
        menuServiceItemRenderer: isShort
          ? { text: { runs: [{ text: "Don't recommend channel" }] }, command: { feedbackEndpoint: { feedbackToken: `channel-of-${shortId(number)}` } } }
          : { text: { runs: [{ text: 'Not interested' }] }, command: { feedbackEndpoint: { feedbackToken: `not-interested-${videoId(number)}` } } }
      }] } } } },
      onSelectCommand: isShort
        ? { reelWatchEndpoint: { videoId: shortId(number) } }
        : { watchEndpoint: { videoId: videoId(number) } },
      metadata: {
        tileMetadataRenderer: {
          title: { simpleText: `${number}. ${pick(TITLES, number)}` },
          lines: isShort ? [line('1.2M views')] : [line(pick(AUTHORS, number)), line('35K views', '3 days ago')]
        }
      },
      header: {
        tileHeaderRenderer: {
          thumbnailOverlays: isShort
            ? []
            : [{ thumbnailOverlayTimeStatusRenderer: number % 11 === 0 ? { style: 'LIVE' } : { style: 'DEFAULT', text: { simpleText: '1:00' } } }]
        }
      }
    }
  }
}

function sequence(continuation = '1') {
  const page = Number(continuation)
  return {
    entries: [AD, ...numbers(page).map(number => ({ command: { reelWatchEndpoint: { videoId: shortId(number) } } }))],
    continuationEndpoint: { continuationCommand: { token: String(page + 1) } }
  }
}

/** The shorts of the account have numbers from 5001, a new feed starts with a single one */
function accountSequence(continuation = '0') {
  const page = Number(continuation)
  const ids = page === 0 ? [5001] : numbers(page).map(number => 5001 + number)
  return { entries: [AD, ...ids.map(number => ({ command: { reelWatchEndpoint: { videoId: shortId(number) } } }))], continuation: String(page + 1) }
}

function shortMenu(id) {
  const feedbackEndpoint = { feedbackToken: `not-interested-${id}` }
  return { overlay: { items: [{ compactLinkRenderer: { icon: { iconType: 'NOT_INTERESTED' }, serviceEndpoint: { commandExecutorCommand: { commands: [{ feedbackEndpoint }] } } } }] } }
}

// --- Invidious: the video, its comments and the search

function video(number) {
  const id = videoId(number)
  return {
    type: 'video',
    videoId: id,
    title: `${number}. ${pick(TITLES, number)}`,
    author: pick(AUTHORS, number),
    authorId: channelId(number),
    authorUrl: `/channel/${channelId(number)}`,
    videoThumbnails: [{ quality: 'maxres', url: `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`, width: 1280, height: 720 }],
    description: 'A description',
    descriptionHtml: 'A description',
    viewCount: number * 1234,
    lengthSeconds: 60,
    published: Math.floor(Date.now() / 1000) - number * 86400,
    liveNow: false,
    isUpcoming: false
  }
}

/** Every 4 seconds, with a pause of one second */
function captions(language) {
  const word = language === 'ru' ? 'Строка' : 'Line'
  const time = seconds => `00:00:${String(seconds).padStart(2, '0')}.000`
  return ['WEBVTT', ...Array.from({ length: 14 }, (_, i) => `${time(i * 4 + 1)} --> ${time(i * 4 + 4)} align:start\n${word} <c>${i + 1}</c> &amp; more`)].join('\n\n')
}

function videoPage(id) {
  const isShort = id.startsWith(shortId('').slice(0, 7))
  const paragraphs = Array.from({ length: 12 }, (_, index) => `Line ${index + 1} of the description.`)

  return {
    ...video(Number(id.slice(7))),
    videoId: id,
    description: ['0:00 Beginning', '0:20 Middle', '0:40 End', ...paragraphs].join('\n'),
    descriptionHtml: paragraphs.join('<br>'),
    likeCount: 78_000,
    dislikeCount: 0,
    genre: 'Education',
    subCountText: '1.2M',
    authorThumbnails: [32, 48].map(width => ({ url: `https://yt3.ggpht.com/${id}`, width, height: width })),
    // Only here the time is a text
    recommendedVideos: numbers(2).map(video).map(item => ({ ...item, published: new Date(item.published * 1000).toISOString() })),
    isFamilyFriendly: true,
    isListed: true,
    // Those that end with a 4 have none
    captions: id.endsWith('4') ? [] : [['English (auto-generated)', 'en'], ['Русский', 'ru']].map(([label, language]) => ({ label, language_code: language, url: `/api/v1/captions/${id}?lang=${language}` })),
    // Without sound, unlike the real one
    formatStreams: [{ itag: '18', type: 'video/mp4; codecs="avc1.42001E, mp4a.40.2"', size: '640x360', qualityLabel: '360p', bitrate: '60000', fps: 12, url: source(isShort ? 'upright.mp4' : 'wide.mp4').url }],
    adaptiveFormats: [
      // An even number has the rate of a picture that stands still, see clip-rules.js
      // The same file each time: the address shows which quality the player asks for
      ...[[135, 480, 854, 40_000], [136, 720, 1280, 60_000], [137, 1080, 1920, 90_000], [264, 1440, 2560, 120_000]].map(([itag, short, long, bitrate]) => {
        const { url, ...places } = source(isShort ? 'upright.mp4' : 'wide.mp4')
        return { itag, type: 'video/mp4; codecs="avc1.64001f"', bitrate: String(bitrate * (Number(id.slice(7)) % 2 ? 10 : 1)), size: isShort ? `${short}x${long}` : `${long}x${short}`, fps: 12, qualityLabel: `${short}p`, url: `${url}&itag=${itag}`, ...places }
      }),
      ...isShort ? [] : [{ itag: 313, type: 'video/webm; codecs="vp9"', bitrate: '900000', size: '3840x2160', fps: 4, qualityLabel: '2160p', ...source('four-k.webm') }],
      { itag: 140, type: 'audio/mp4; codecs="mp4a.40.2"', bitrate: '32000', audioQuality: 'AUDIO_QUALITY_MEDIUM', audioSampleRate: 44100, audioChannels: 2, ...source('sound.m4a') }
    ]
  }
}

/** The player asks for the parts of a file by the places of its `moov` and `sidx` boxes, or of the `Cues` of a WebM file */
export function source(name) {
  const file = files[name]
  if (name.endsWith('.webm')) {
    const cues = file.indexOf('1c53bb6b', 'hex')
    // Its length is a number of two bytes
    return { url: address(name), init: `0-${cues - 1}`, index: `${cues}-${cues + 5 + (file.readUInt16BE(cues + 4) & 0x3fff)}` }
  }

  const places = {}
  for (let start = 0; !places.sidx; start += file.readUInt32BE(start)) {
    places[file.toString('latin1', start + 4, start + 8)] = [start, start + file.readUInt32BE(start) - 1]
  }

  return {
    url: address(name),
    init: `0-${places.moov[1]}`,
    index: places.sidx.join('-')
  }
}

const address = (name) => `https://media.test/${name}?dur=60&expire=${Math.floor(Date.now() / 1000) + 21600}`

function comments(continuation) {
  const isReply = continuation?.startsWith('reply')
  const page = Number(continuation) || 1

  return {
    commentCount: 506,
    continuation: isReply ? undefined : String(page + 1),
    comments: numbers(page).slice(0, isReply ? 3 : 20).map(number => ({
      commentId: `${continuation}-${number}`,
      author: `@user-${number}`,
      authorId: `UCuser${number}`,
      authorThumbnail: `https://yt3.ggpht.com/user${number}`,
      authorIsChannelOwner: number === 3,
      isPinned: number === 1,
      isSponsor: false,
      creatorHeart: number === 2 ? {} : undefined,
      likeCount: number * 7,
      contentHtml: pick(TEXTS, number),
      published: Math.floor(Date.now() / 1000) - number * 86400,
      replies: !isReply && number % 2 ? { replyCount: 3, continuation: `reply${number}` } : undefined
    }))
  }
}

let written = 0

/** A text with "refuse" is not taken */
function writtenComment(path, { commentText = '' }) {
  const actionResult = commentText.includes('refuse')
    ? { status: 'STATUS_FAILED', feedbackText: { runs: [{ text: 'Comment failed to post' }] } }
    : { status: 'STATUS_SUCCEEDED' }
  if (path.endsWith('/perform_comment_action')) { return { actions: [{ removeCommentAction: { actionResult } }] } }

  const isReply = path.endsWith('/create_comment_reply')
  return {
    actionResult,
    actions: [{
      commentRenderer: {
        commentId: `written${++written}${isReply ? '.reply' : ''}`,
        authorText: { simpleText: '@owner' },
        authorThumbnail: { thumbnails: [{ url: 'https://yt3.ggpht.com/owner' }] }
      }
    }]
  }
}

// --- Files

function picture(pathname) {
  // A real cover, to see its colour in the player of the music
  if (process.env.OFFLINE_COVER && !pathname.startsWith('/vi')) { return { headers: { 'Content-Type': 'image/jpeg' }, body: readFileSync(process.env.OFFLINE_COVER) } }

  const number = Number(pathname.match(/test(?:vid|sho)(\d{4})/)?.[1]) || 0
  const isUpright = pathname.includes('oardefault')
  // As YouTube: a small grey picture where a short has no upright one, or a video no big one
  const isMissing = number % 3 === 0 && (isUpright || pathname.includes('hq720'))
  const [width, height] = isMissing ? [120, 90] : isUpright ? [405, 720] : pathname.startsWith('/vi') ? [480, 270] : [88, 88]
  const color = isMissing ? '#ccc' : `hsl(${number * 47 % 360} 45% 45%)`

  return {
    headers: { 'Content-Type': 'image/svg+xml' },
    body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${color}"/><text x="50%" y="50%" fill="#fff" font-size="40" text-anchor="middle">${number || ''}</text></svg>`
  }
}

function media(file, range) {
  if (!file) { return { status: 404 } }

  const [start, end] = range?.match(/(\d+)-(\d*)/)?.slice(1).map(Number) ?? [0]
  const last = Math.min(end || file.length - 1, file.length - 1)
  return {
    status: range ? 206 : 200,
    headers: { 'Content-Type': 'video/mp4', 'Content-Range': `bytes ${start}-${last}/${file.length}`, 'Access-Control-Expose-Headers': '*' },
    body: file.subarray(start, last + 1)
  }
}
