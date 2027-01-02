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

export const files = Object.fromEntries(['wide.mp4', 'upright.mp4', 'sound.m4a', 'four-k.webm'].map(name => {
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

  if (/^(?:i\d?\.ytimg|yt3\.ggpht)\.com$/.test(hostname)) { return picture(pathname) }
  // A video with a 7 at the end is refused, as from an address that Yandex does not like
  if (hostname === 'api.browser.yandex.ru' && /youtu\.be\/[\w-]{10}7/.test(body)) { return { status: 402 } }
  if (hostname === 'api.browser.yandex.ru') { return { body: yandex(pathname, body) } }
  // The sign-in to Yandex: a code with a 0 is wrong
  if (hostname === 'oauth.yandex.ru') { return /code=\w*0/.test(body) ? { status: 400, ...json({ error: 'bad_verification_code' }) } : json({ access_token: 'offline', expires_in: 3600 }) }
  if (hostname === 'login.yandex.ru') { return json({ login: 'offline-tester' }) }
  // An address for the account works only unlocked, and without the token of the session that has no account
  if (hostname === 'media.test' && searchParams.has('locked') && (searchParams.get('sig') !== 'enilffo' || searchParams.has('pot'))) { return { status: 403 } }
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
    if (/\/like\/(?:like|dislike|removelike)$/.test(pathname)) {
      const status = { like: 'LIKE', dislike: 'DISLIKE', removelike: 'INDIFFERENT' }[pathname.split('/').at(-1)]
      const { videoId } = JSON.parse(body).target
      console.log('rated', videoId, status)
      RATINGS.set(videoId, status)
      return json({})
    }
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
    if (pathname === '/' || pathname === '/watch') { return { headers: { 'Content-Type': 'text/html' }, body: watchPage(searchParams.get('v')) } }
    if (pathname === '/vm.js') { return { body: KEY_MAKER } }
    if (pathname.endsWith('/base.js')) { return { body: PLAYER } }
    if (pathname.endsWith('/GenerateIT')) { return json(['b2ZmbGluZQ']) }
    // Tells which player YouTube uses now
    if (pathname === '/iframe_api') { return { body: "var scriptUrl = 'https:\\/\\/www.youtube.com\\/s\\/player\\/0ff11ne0\\/www-widgetapi.vflset\\/www-widgetapi.js'" } }
    if (pathname.endsWith('/player')) { return json(playerAnswer(JSON.parse(body))) }
    // The next videos of a session, in one request
    if (pathname.endsWith('/get_watch')) {
      const { playerRequest: { videoId, params }, context } = JSON.parse(body)
      return json([
        { responseType: 'STREAMING_WATCH_RESPONSE_TYPE_PLAYER_RESPONSE', playerResponse: playerAnswer({ videoId, params, context }) },
        { responseType: 'STREAMING_WATCH_RESPONSE_TYPE_WATCH_NEXT_RESPONSE', watchNextResponse: nextAnswer(videoId) }
      ])
    }
    if (pathname === '/api/timedtext') { return { headers: { 'Content-Type': 'text/vtt' }, body: captions(searchParams.get('lang')) } }
    if (pathname.endsWith('/search')) {
      const { context, continuation } = JSON.parse(body)
      return json(context.client.clientName === 'WEB' ? searchAnswer(continuation) : tvSearch(continuation))
    }
    if (pathname.endsWith('/next')) {
      const { context, continuation, videoId } = JSON.parse(body)
      if (context.client.clientName !== 'WEB') { return json(tvWatch(videoId)) }
      return json(continuation ? comments(continuation) : nextAnswer(videoId))
    }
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

  return { status: 404 }
}

const updateFile = process.env.OFFLINE_UPDATE

function release() {
  if (!updateFile) { return { tag_name: 'v0.0.0', assets: [] } }

  const digest = `sha256:${createHash('sha256').update(readFileSync(updateFile)).digest('hex')}`
  return { tag_name: 'v99.0.0', assets: [{ name: basename(updateFile), digest, browser_download_url: 'https://github.com/Mourat/update' }] }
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

/** Only the answer about a short tells how the user rated it, as with the real one */
const RATINGS = new Map()

function shortMenu(id) {
  const feedbackEndpoint = { feedbackToken: `not-interested-${id}` }
  const likeButton = { likeButtonRenderer: { target: { videoId: id }, likeStatus: RATINGS.get(id) ?? 'INDIFFERENT' } }
  return { likeButton, overlay: { items: [{ compactLinkRenderer: { icon: { iconType: 'NOT_INTERESTED' }, serviceEndpoint: { commandExecutorCommand: { commands: [{ feedbackEndpoint }] } } } }] } }
}

// --- YouTube's site: the video, its comments and the search

const text = value => ({ simpleText: value })
const views = number => `${(number * 1234).toLocaleString('en')} views`
const channelLink = number => ({ browseEndpoint: { browseId: channelId(number), canonicalBaseUrl: `/channel/${channelId(number)}` } })
const photo = id => ({ thumbnails: [48, 88].map(width => ({ url: `https://yt3.ggpht.com/${id}`, width, height: width })) })
const isUpright = id => id.startsWith(shortId('').slice(0, 7))

/** As little of YouTube's player as `youtubei.js` needs to unlock an address: the signature is turned round */
const PLAYER = `(function(g){
g.L=class{constructor(a){this.u=new URL(a)}set(k,v){this.u.searchParams.set(k,v)}get(k){return this.u.searchParams.get(k)}};
var open=function(a,b="",c=""){a=new g.L(a,!0);a.set("alr","yes");c&&a.set(b,c.split("").reverse().join(""));return a};
var start=function(){return {signatureTimestamp:20000}};g.o=open;g.s=start})(_yt_player);`

/** The real page starts a program that proves a browser, this one gives any key at once */
const KEY_MAKER = `window.keyMaker = { a: (program, ready) => {
  ready((done, [, , makers]) => { makers.push(() => id => id); done('offline') })
  return []
} }`

function watchPage(id) {
  const config = {
    INNERTUBE_API_KEY: 'offline',
    INNERTUBE_API_VERSION: 'v1',
    INNERTUBE_CONTEXT: { client: { hl: 'en', gl: 'US', clientName: 'WEB', clientVersion: '2.20261215.01.00', visitorData: VISITOR_DATA, osName: 'Windows', osVersion: '10.0' } },
    PLAYER_JS_URL: '/s/player/0ff11ne1/player_es6.vflset/en_US/base.js'
  }
  const challenge = { R: { bgChallenge: {
    interpreterUrl: { privateDoNotAccessOrElseTrustedResourceUrlWrappedValue: 'https://www.youtube.com/vm.js' }, program: 'offline', globalName: 'keyMaker'
  } } }

  return `<script>ytcfg.set(${JSON.stringify(config)});</script><script>window.ytAtN(${JSON.stringify(challenge)})</script>` +
    (id ? `<script>var ytInitialData = ${JSON.stringify(nextAnswer(id))};</script>` : '')
}

/** itag, the sides, and the bits per second: of the file here, and of a real video for OFFLINE_SPEED */
export const QUALITIES = [
  [160, 144, 256, 0, 110_000], [133, 240, 426, 0, 250_000], [134, 360, 640, 0, 600_000], [135, 480, 854, 40_000, 1_100_000],
  [136, 720, 1280, 60_000, 2_200_000], [137, 1080, 1920, 90_000, 4_400_000], [264, 1440, 2560, 120_000, 10_000_000]
]

function playerAnswer({ videoId: id, params, context }) {
  // The account, which asks as the TV app, gets what the others are refused. Its formats have locked addresses
  const isAccount = context.client.clientName === 'TVHTML5'
  if (process.env.OFFLINE_REFUSED && !isAccount) { return { playabilityStatus: { status: 'LOGIN_REQUIRED', reason: 'Sign in to confirm you’re not a bot' } } }

  const number = Number(id.slice(7))
  if (id === process.env.OFFLINE_REFUSED_ID && !isAccount) { return { playabilityStatus: { status: 'LOGIN_REQUIRED', reason: 'Sign in to confirm you’re not a bot' } } }
  // YouTube may refuse requests without ads one day
  if (id === 'testvid0033' && params) { return { playabilityStatus: { status: 'UNPLAYABLE', reason: 'Not without ads' } } }
  // The music video of song 12
  if (number === 512) { return { playabilityStatus: { status: 'UNPLAYABLE', reason: 'Not available in your country' } } }
  const paragraphs = Array.from({ length: 12 }, (_, index) => `Line ${index + 1} of the description.`)
  const file = isUpright(id) ? 'upright.mp4' : 'wide.mp4'
  const range = places => { const [start, end] = places.split('-'); return { start, end } }
  const format = (itag, name, rest) => {
    const { url, init, index } = source(name)
    return {
      itag, ...isAccount ? { signatureCipher: `s=offline&sp=sig&url=${encodeURIComponent(`${url}&itag=${itag}&locked=1`)}` } : { url: `${url}&itag=${itag}` }, initRange: range(init), indexRange: range(index), lastModified: '1700000000000000',
      contentLength: String(files[name].length), approxDurationMs: '60000', projectionType: 'RECTANGULAR', ...rest
    }
  }
  const rate = bitrate => bitrate * (number % 2 ? 10 : 1)
  const size = (short, long) => isUpright(id) ? { width: short, height: long } : { width: long, height: short }

  return {
    responseContext: { visitorData: VISITOR_DATA },
    playabilityStatus: { status: 'OK', playableInEmbed: true },
    videoDetails: {
      videoId: id, title: `${number}. ${pick(TITLES, number)}`, lengthSeconds: '60', channelId: channelId(number), author: pick(AUTHORS, number),
      shortDescription: ['0:00 Beginning', '0:20 Middle', '0:40 End', ...paragraphs].join('\n'), viewCount: String(number * 1234),
      thumbnail: { thumbnails: [{ url: `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`, width: 1280, height: 720 }] },
      isCrawlable: true, allowRatings: true, isPrivate: false, isLiveContent: false
    },
    microformat: { playerMicroformatRenderer: {
      title: text(`${number}. ${pick(TITLES, number)}`), isFamilySafe: true, isUnlisted: false, category: 'Education', viewCount: String(number * 1234),
      publishDate: published(number), uploadDate: published(number), thumbnail: { thumbnails: [] }
    } },
    // Those that end with a 4 have none
    ...!id.endsWith('4') && { captions: { playerCaptionsTracklistRenderer: {
      captionTracks: [['English (auto-generated)', 'en'], ['Русский', 'ru']].map(([name, languageCode]) => ({
        baseUrl: `https://www.youtube.com/api/timedtext?v=${id}&lang=${languageCode}`, name: text(name), vssId: `.${languageCode}`, languageCode, isTranslatable: false
      })),
      audioTracks: [{ captionTrackIndices: [0, 1] }], translationLanguages: [], defaultAudioTrackIndex: 0
    } } },
    ...process.env.OFFLINE_SPEED && { playerConfig: { mediaCommonConfig: { mediaUstreamerRequestConfig: { videoPlaybackUstreamerConfig: 'AAAA' } } } },
    streamingData: {
      expiresInSeconds: '21600',
      ...process.env.OFFLINE_SPEED && { serverAbrStreamingUrl: `https://offline.googlevideo.com/videoplayback?file=${file}` },
      // Without sound, unlike the real one
      formats: [format(18, file, { mimeType: 'video/mp4; codecs="avc1.42001E, mp4a.40.2"', bitrate: 60_000, fps: 12, qualityLabel: '360p', ...size(360, 640), audioQuality: 'AUDIO_QUALITY_LOW', audioChannels: 2, audioSampleRate: '44100' })],
      adaptiveFormats: [
        // The same file each time: the address shows which quality the player asks for.
        // An even number has the rate of a picture that stands still, see clip-rules.js
        ...(process.env.OFFLINE_SPEED ? QUALITIES : QUALITIES.slice(3)).map(([itag, short, long, light, heavy]) => {
          const bitrate = process.env.OFFLINE_SPEED ? heavy : rate(light)
          return format(itag, file, { mimeType: 'video/mp4; codecs="avc1.64001f"', bitrate, averageBitrate: bitrate, fps: 12, qualityLabel: `${short}p`, ...size(short, long) })
        }),
        ...isUpright(id) || process.env.OFFLINE_SPEED ? [] : [format(313, 'four-k.webm', { mimeType: 'video/webm; codecs="vp9"', bitrate: 900_000, averageBitrate: 900_000, fps: 4, qualityLabel: '2160p', width: 3840, height: 2160 })],
        format(140, 'sound.m4a', { mimeType: 'audio/mp4; codecs="mp4a.40.2"', bitrate: 32_000, averageBitrate: 32_000, audioQuality: 'AUDIO_QUALITY_MEDIUM', audioSampleRate: '44100', audioChannels: 2 })
      ]
    }
  }
}

/** Every 4 seconds, with a pause of one second */
function captions(language) {
  const word = language === 'ru' ? 'Строка' : 'Line'
  const time = seconds => `00:00:${String(seconds).padStart(2, '0')}.000`
  return ['WEBVTT', ...Array.from({ length: 14 }, (_, i) => `${time(i * 4 + 1)} --> ${time(i * 4 + 4)} align:start\n${word} <c>${i + 1}</c> &amp; more`)].join('\n\n')
}

const published = number => new Date(Date.now() - number * 86_400_000).toISOString()

/** A video with a 3 at the end belongs to two channels: it has a stack of pictures and no number of subscribers */
function owner(id) {
  const number = Number(id.slice(7))
  if (number % 10 !== 3) {
    return { title: { runs: [{ text: pick(AUTHORS, number), navigationEndpoint: channelLink(number) }] }, thumbnail: photo(id), subscriberCountText: text('1.2M subscribers'), navigationEndpoint: channelLink(number) }
  }

  const avatar = name => ({ avatarViewModel: { image: { sources: photo(name).thumbnails } } })
  const channel = (number, subscribers) => ({ listItemViewModel: {
    title: { content: pick(AUTHORS, number) },
    subtitle: { content: `\u200e\u2068@channel${number}\u2069 • \u2068${subscribers} subscribers\u2069` },
    rendererContext: { commandContext: { onTap: { innertubeCommand: channelLink(number) } } }
  } })
  const listItems = [channel(number, '5.26K'), channel(number + 1, '187')]
  const showDialogCommand = { panelLoadingStrategy: { inlineContent: { dialogViewModel: {
    header: { dialogHeaderViewModel: { headline: { content: 'Collaborators' } } }, customContent: { listViewModel: { listItems } }
  } } } }
  return {
    attributedTitle: { content: `${pick(AUTHORS, number)} and ${pick(AUTHORS, number + 1)}` },
    avatarStack: { avatarStackViewModel: { avatars: [avatar(id), avatar(`${id}-2`)], rendererContext: {} } },
    navigationEndpoint: { showDialogCommand }
  }
}

function nextAnswer(id) {
  const number = Number(id.slice(7))
  const lockup = number => ({ lockupViewModel: {
    contentId: videoId(number), contentType: 'LOCKUP_CONTENT_TYPE_VIDEO',
    contentImage: { thumbnailViewModel: {
      image: { sources: [{ url: `https://i.ytimg.com/vi/${videoId(number)}/hqdefault.jpg`, width: 336, height: 188 }] },
      overlays: [{ thumbnailBottomOverlayViewModel: { badges: [{ thumbnailBadgeViewModel: { text: '1:00', badgeStyle: 'THUMBNAIL_OVERLAY_BADGE_STYLE_DEFAULT' } }] } }]
    } },
    metadata: { lockupMetadataViewModel: {
      title: { content: `${number}. ${pick(TITLES, number)}` },
      image: { decoratedAvatarViewModel: {
        avatar: { avatarViewModel: { image: { sources: photo(videoId(number)).thumbnails } } }, a11yLabel: `Go to channel ${pick(AUTHORS, number)}`,
        rendererContext: { commandContext: { onTap: { innertubeCommand: channelLink(number) } } }
      } },
      metadata: { contentMetadataViewModel: { delimiter: ' • ', metadataRows: [
        { metadataParts: [{ text: { content: pick(AUTHORS, number) } }] },
        { metadataParts: [{ text: { content: views(number) } }, { text: { content: `${number} days ago` } }] }
      ] } }
    } }
  } })

  return {
    responseContext: { visitorData: VISITOR_DATA },
    contents: { twoColumnWatchNextResults: {
      results: { results: { contents: [
        { videoPrimaryInfoRenderer: { title: { runs: [{ text: `${number}. ${pick(TITLES, number)}` }] }, viewCount: { videoViewCountRenderer: { viewCount: text(views(number)), originalViewCount: String(number * 1234) } }, dateText: text('Jan 1, 2026'), relativeDateText: text(`${number} days ago`) } },
        { videoSecondaryInfoRenderer: { owner: { videoOwnerRenderer: owner(id) }, attributedDescription: { content: 'A description' } } }
      ] } },
      secondaryResults: { secondaryResults: { results: numbers(2).map(lockup) } }
    } },
    playerOverlays: { playerOverlayRenderer: { autoplay: { playerOverlayAutoplayRenderer: {
      title: text('Up next'), videoId: videoId(numbers(2)[4]), videoTitle: text(pick(TITLES, numbers(2)[4])), byline: text(pick(AUTHORS, numbers(2)[4])), countDownSecs: 8, background: photo(videoId(numbers(2)[4]))
    } } } },
    engagementPanels: [{ engagementPanelSectionListRenderer: {
      panelIdentifier: 'engagement-panel-comments-section', header: { engagementPanelTitleHeaderRenderer: { title: text('Comments'), contextualInfo: text('506') } }
    } }]
  }
}

/** The form of a real answer. The second row does not belong to the results */
function tvSearch(continuation = 'found1') {
  const page = Number(continuation.slice(5))
  const channel = { tileRenderer: {
    contentType: 'TILE_CONTENT_TYPE_CHANNEL',
    header: { tileHeaderRenderer: { thumbnail: { thumbnails: [{ url: '//yt3.ggpht.com/found' }] } } },
    metadata: { tileMetadataRenderer: { title: text('Found channel'), lines: ['@found', '19.9K subscribers'].map(words => ({ lineRenderer: { items: [{ lineItemRenderer: { text: text(words) } }] } })) } },
    onSelectCommand: { browseEndpoint: { browseId: channelId(1) } }
  } }
  const row = { items: [...page === 1 ? [channel] : [], ...numbers(page).map(number => tile(200 + number, false))], continuations: [{ nextContinuationData: { continuation: `found${page + 1}` } }] }
  const shelf = list => ({ shelfRenderer: { content: { horizontalListRenderer: list } } })
  return page === 1
    ? { contents: { sectionListRenderer: { contents: [shelf(row), shelf({ items: [tile(900, false)], continuations: [{ nextContinuationData: { continuation: 'other' } }] })] } } }
    : { continuationContents: { horizontalListContinuation: row } }
}

/** YouTube offers a video that does not stand among the recommendations */
const offered = id => videoId(Number(id.slice(7)) + 400)

/** What stands beside a video, as the TV app gets it */
function tvWatch(id) {
  const number = Number(id.slice(7))
  const likeButton = { likeButtonRenderer: { likeStatus: number % 10 === 5 ? 'LIKE' : 'INDIFFERENT', likeCount: number * 7 } }
  const panel = (panelIdentifier, header) => ({ engagementPanelSectionListRenderer: { panelIdentifier, header: { engagementPanelTitleHeaderRenderer: header }, content: {} } })
  return {
    contents: { singleColumnWatchNextResults: {
      results: { results: { contents: [{ itemSectionRenderer: { contents: [{ videoMetadataRenderer: {
        videoId: id,
        title: { runs: [{ text: `${number}. ${pick(TITLES, number)}` }] },
        description: { runs: [{ text: 'A description <b>of the TV</b>\nhttps://example.com/page\n0:20 Middle' }] },
        dateText: text(`${number}d ago`),
        publishedTimeText: text('Published on Jan 1, 2026'),
        viewCount: { videoViewCountRenderer: { viewCount: text(views(number)), originalViewCount: String(number * 1234) } },
        owner: { videoOwnerRenderer: owner(id) },
        likeButton
      } }] } }] } },
      autoplay: { autoplay: { sets: [{ mode: 'NORMAL', autoplayVideoRenderer: { autonavEndpointRenderer: { endpoint: { watchEndpoint: { videoId: offered(id) } } } } }] } },
      pivot: { sectionListRenderer: { contents: [{ shelfRenderer: { content: { horizontalListRenderer: { items: [tile(number, false), tile(7, true), ...numbers(2).map(other => tile(other, false))] } } } }] } }
    } },
    playerOverlays: { playerOverlayRenderer: { autoplay: { playerOverlayTvAutoplayRenderer: { title: text('Up next'), videoTitle: text('Offered by YouTube'), byline: text('Test Channel') } } } },
    engagementPanels: [panel('video-description-ep-identifier', {}), panel('comment-item-section', { title: text('Comments'), contextualInfo: { runs: [{ text: '506' }] } })]
  }
}

function searchAnswer(continuation = '1') {
  const page = Number(continuation)
  const found = number => ({ videoRenderer: {
    videoId: videoId(number), title: { runs: [{ text: `${number}. ${pick(TITLES, number)}` }] },
    thumbnail: { thumbnails: [{ url: `https://i.ytimg.com/vi/${videoId(number)}/hqdefault.jpg`, width: 360, height: 202 }] },
    ownerText: { runs: [{ text: pick(AUTHORS, number), navigationEndpoint: channelLink(number) }] },
    channelThumbnailSupportedRenderers: { channelThumbnailWithLinkRenderer: { thumbnail: photo(videoId(number)) } },
    // Without the mark on the picture YouTube.js takes a video for a live one
    thumbnailOverlays: [{ thumbnailOverlayTimeStatusRenderer: { text: text('1:00'), style: 'DEFAULT' } }],
    lengthText: text('1:00'), viewCountText: text(views(number)), publishedTimeText: text(`${number} days ago`),
    navigationEndpoint: { watchEndpoint: { videoId: videoId(number) } }
  } })
  const contents = [{ itemSectionRenderer: { contents: numbers(page).map(found) } }, more(String(page + 1), 'SEARCH')]

  return page === 1
    ? { estimatedResults: '1000', contents: { twoColumnSearchResultsRenderer: { primaryContents: { sectionListRenderer: { contents } } } } }
    : { header: { searchHeaderRenderer: {} }, onResponseReceivedCommands: [{ appendContinuationItemsAction: { continuationItems: contents, targetId: 'search-feed' } }] }
}

const more = (token, kind) => ({ continuationItemRenderer: {
  trigger: 'CONTINUATION_TRIGGER_ON_ITEM_SHOWN', continuationEndpoint: { continuationCommand: { token, request: `CONTINUATION_REQUEST_TYPE_${kind}` } }
} })

function comments(continuation) {
  const isReply = continuation.startsWith('reply')
  // The first question of the app is a token of its own
  const page = Number(continuation) || 1
  const shown = numbers(page).slice(0, isReply ? 3 : 20)
  const key = number => `${isReply ? continuation : page}-${number}`

  const threads = shown.map(number => ({ commentThreadRenderer: {
    commentViewModel: { commentViewModel: { commentId: key(number), commentKey: key(number), toolbarStateKey: `state${key(number)}`, ...number === 1 && !isReply && { pinnedText: 'Pinned' } } },
    ...!isReply && number % 2 && { replies: { commentRepliesRenderer: {
      subThreads: [more(`reply${number}`, 'WATCH_NEXT')], viewReplies: { buttonRenderer: { text: { runs: [{ text: '3 replies' }] } } }
    } } }
  } }))
  const mutations = shown.flatMap(number => [
    { payload: { commentEntityPayload: {
      key: key(number),
      properties: { commentId: key(number), content: { content: pick(TEXTS, number).replaceAll('<br>', '\n') }, publishedTime: `${number} days ago`, replyLevel: isReply ? 1 : 0 },
      author: { channelId: `UCuser${number}`, displayName: `@user-${number}`, avatarThumbnailUrl: `https://yt3.ggpht.com/user${number}`, isCreator: number === 3 },
      toolbar: { likeCountNotliked: String(number * 7), replyCount: number % 2 ? '3' : '' }
    } } },
    { payload: { engagementToolbarStateEntityPayload: { key: `state${key(number)}`, heartState: number === 2 ? 'TOOLBAR_HEART_STATE_HEARTED' : 'TOOLBAR_HEART_STATE_UNHEARTED' } } }
  ])
  const continuationItems = isReply ? threads : [...threads, more(String(page + 1), 'WATCH_NEXT')]
  const isFirst = !isReply && !Number(continuation)

  return {
    onResponseReceivedEndpoints: isFirst
      ? [
          { reloadContinuationItemsCommand: { targetId: 'comments-section', slot: 'RELOAD_CONTINUATION_SLOT_HEADER', continuationItems: [{ commentsHeaderRenderer: { countText: { runs: [{ text: '506' }, { text: ' Comments' }] } } }] } },
          { reloadContinuationItemsCommand: { targetId: 'comments-section', slot: 'RELOAD_CONTINUATION_SLOT_BODY', continuationItems } }
        ]
      : [{ appendContinuationItemsAction: { targetId: 'comments-section', continuationItems } }],
    frameworkUpdates: { entityBatchUpdate: { mutations } }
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
