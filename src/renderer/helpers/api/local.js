import { ClientType, Constants, Innertube, Misc, Platform, Player, Session, Utils, YT, YTNodes } from 'youtubei.js'
import { parseLooseJSON } from 'bgutils-js/utils'

import store from '../../store/index'
import { getWatchPage, isSignedIn, search, searchMore } from './account'
import { isAccountAllowed, loadWithAccount, unlockAddresses } from './account-video'
import { askWithSession, keepSession } from './kept-session'
import { getContentLanguage, readInEnglish } from './content-language'
import { PlayerCache } from './PlayerCache'
import { toEnglish } from './to-english'
import {
  CHANNEL_HANDLE_REGEX,
  calculatePublishedDate,
  deepCopy,
  escapeHTML,
  extractNumberFromString,
} from '../utils'

const TRACKING_PARAM_NAMES = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
]
const YOUTUBE_REDIRECT_HOSTS = ['youtube.com', 'www.youtube.com']

/**
 * @param {URL} url
 * @returns {string|null|undefined} The q value, null when missing, or undefined for a non-redirect URL.
 */
function getYouTubeRedirectTarget(url) {
  if (!YOUTUBE_REDIRECT_HOSTS.includes(url.hostname) || url.pathname !== '/redirect') {
    return undefined
  }

  return url.searchParams.get('q')
}

Platform.shim.eval = (data) => {
  return new Promise((resolve, reject) => {
    const code = data.output

    // Generate a unique ID, as there may be multiple eval calls going on at the same time (e.g. DASH manifest generation)
    const messageId = crypto.randomUUID()

    const iframe = document.getElementById('sigFrame')

    /** @param {MessageEvent} event */
    const listener = (event) => {
      if (event.source === iframe.contentWindow && typeof event.data === 'string') {
        const data = JSON.parse(event.data)

        if (data.id === messageId) {
          window.removeEventListener('message', listener)

          if (data.error) {
            reject(data.error)
          } else {
            resolve(data.result)
          }
        }
      }
    }

    window.addEventListener('message', listener)
    iframe.contentWindow.postMessage(JSON.stringify({ id: messageId, code }), '*')
  })
}

/**
 * @param {object} options
 * @param {boolean} options.withPlayer set to true to get an instance that can decode the streaming URLs
 * @param {import('youtubei.js').ClientType} options.clientType use an alterate client
 * @param {boolean} options.generateSessionLocally generate the session locally or let YouTube generate it (local is faster, remote is more accurate)
 * @param {?import('youtubei.js').Types.FetchFunction} options.fetchFunc optional custom fetch function
 */
async function createSession({ withPlayer = false, clientType = undefined, generateSessionLocally = true, fetchFunc = null } = {}) {
  let cache
  if (withPlayer) {
    cache = new PlayerCache()
  }
  const lang = await getContentLanguage()

  return await Session.create({
    lang,
    // This setting is enabled by default and results in YouTube.js reusing the same session across different Session instances.
    // That behavior is highly undesirable for FreeTube, as we want to create a new session every time to limit tracking.
    enable_session_cache: false,
    retrieve_innertube_config: !generateSessionLocally,
    user_agent: navigator.userAgent,

    retrieve_player: !!withPlayer,
    client_type: clientType,

    // use browser fetch
    fetch: readInEnglish(lang, fetchFunc ?? ((input, init) => fetch(input, init))),
    cache,
    generate_session_locally: !!generateSessionLocally
  })
}

/**
 * @param {Parameters<createSession>[0]} [options={}]
 * @see {@linkcode createSession} for the description of the various options
 */
export async function createInnertube(options = {}) {
  const session = await createSession(options)
  return new Innertube(session)
}

/** @type {Innertube | null} */
let searchSuggestionsSession = null

export async function getLocalSearchSuggestions(query) {
  // The search suggestions endpoint does not like search queries larger than 100
  // so return an empty array instead
  if (query.length > 100) {
    return []
  }

  // reuse innertube instance to keep the search suggestions snappy
  if (searchSuggestionsSession === null) {
    searchSuggestionsSession = await createInnertube()
  }

  return await searchSuggestionsSession.getSearchSuggestions(query)
}

export async function getLocalPlaylist(id) {
  const innertube = await createInnertube()
  return await innertube.getPlaylist(id)
}

/**
 * @param {import('youtubei.js').YT.Playlist} playlist
 * @returns {Promise<import('youtubei.js').YT.Playlist|null>} null when no valid playlist can be found (e.g. `empty continuation response`)
 */
export async function getLocalPlaylistContinuation(playlist) {
  try {
    return await playlist.getContinuation()
  } catch (error) {
    // Youtube can provide useless continuation data
    if (!error.message.includes('Got empty continuation response.')) {
      // Re-throw unhandled error
      throw error
    }

    return null
  }
}

/**
 * Callback for processing a Local playlist.
 *
 * @callback untilEndOfLocalPlayListCallback
 * @param {import('youtubei.js').YT.Playlist} playlist
 */

/**
 * @param {import('youtubei.js').YT.Playlist} playlist
 * @param {untilEndOfLocalPlayListCallback} callback
 */
export async function untilEndOfLocalPlayList(playlist, callback) {
  callback(playlist)

  while (playlist != null && playlist.has_continuation) {
    playlist = await getLocalPlaylistContinuation(playlist)

    if (playlist != null) { callback(playlist) }
  }
}

/**
 * @param {string} query
 */
export async function getLocalSearchResults(query) {
  if (await isSignedIn()) {
    try {
      const found = await search(query)
      if (found.results.length > 0) { return found }
    } catch (error) {
      console.warn('The account gets no search results', error)
    }
  }

  const innertube = await createInnertube()
  const response = await innertube.search(query, { prioritize: 'relevance', type: 'all', features: [] })

  return handleSearchResponse(response)
}

/**
 * @param {YT.Search | string} page the last one, a string: of a search with the account
 */
export async function getLocalSearchContinuation(page) {
  if (typeof page === 'string') { return searchMore(page) }

  return handleSearchResponse(await page.getContinuation())
}

/**
 * @param {string} url
 * @param {string} kind
 * @param {string} language
 */
async function getHTMLPage(url, kind, language) {
  // This returns session/tracking cookies but they get removed in onHeadersReceived in the main process before they are saved by Electron
  const htmlResponse = await fetch(url,
    {
      headers: {
        'Accept-Language': language,
        // The "Cookie" header is forbidden by the fetch spec, so we set it as X-Cookie here
        // and then convert it to the Cookie header in the main process
        'X-Cookie': `PREF=tz=${Intl.DateTimeFormat().resolvedOptions().timeZone.replace('/', '.')}`
      }
    }
  )

  const htmlPage = await htmlResponse.text()

  const ytConfigStr = htmlPage.match(/ytcfg\.set\(({.+?})\);/s)?.[1]
  if (!ytConfigStr) {
    // required for botguard
    throw new Error(`Could not find ytcfg in the ${kind} HTML page`)
  }

  const ytConfig = JSON.parse(ytConfigStr)

  const initialAttestationDataMatch = htmlPage.match(/window\.ytAtN\(\s*({[\s\S]*?})\s*\)/)

  if (!initialAttestationDataMatch) {
    // required for botguard
    throw new Error(`Could not find challenge in the ${kind} HTML page`)
  }

  let initialAttestationData

  try {
    initialAttestationData = parseLooseJSON(initialAttestationDataMatch[1])
  } catch (e) {
    const error = new Error(`Failed to parse the ${kind} home page initial attestation data`, { cause: e })
    console.error(error, initialAttestationDataMatch[1])
    throw error
  }

  let playerId = ytConfig.PLAYER_JS_URL?.match(/player\/([^/]+)\//)?.[1]

  playerId ??= htmlPage.match(/<script[^>]+src="[^">]+player\/([^/]+)\/[^"]+\/base.js"/)?.[1]

  return {
    htmlPage,
    ytConfig,
    initialAttestationData,
    playerId
  }
}

/**
 * @param {string} videoId
 * @param {(input, init) => Promise<Response>} fetchFunc
 * @param {boolean} forceHomepage
 */
async function getWatchHTMLWatchPage(videoId, fetchFunc, forceHomepage) {
  const language = await getContentLanguage()
  let htmlPage, ytConfig, initialAttestationData

  // eslint-disable-next-line no-unassigned-vars
  let playerResponse
  let nextResponse
  /** @type {string | undefined} */
  let playerId

  if (forceHomepage || sessionStorage.getItem('playerHtmlHomepageFallback') === '1') {
    ({ ytConfig, initialAttestationData, playerId } = await getHTMLPage('https://www.youtube.com', 'home', language))
  } else {
    try {
      ({ htmlPage, ytConfig, initialAttestationData, playerId } = await getHTMLPage(`https://www.youtube.com/watch?v=${videoId}&bpctr=9999999999&has_verified=1`, 'watch', language))

      // Using the player response from the HTML page leads to 403
      // There should be a way to use it with a different environment but I was not able to find how
      // It will be retrieved from '/player' endpoint
      /*
      const playerResponseStr = htmlPage.match(/ytInitialPlayerResponse\s*=\s*(\{.+?\});/)?.[1]

      // not fatal if it is missing as we can retrieve it from Innertube ourselves
      if (playerResponseStr) {
        try {
          playerResponse = JSON.parse(playerResponseStr)
        } catch (e) {
          console.warn('/player response extracted from the HTML page is invalid JSON', e)
        }
      } else {
        console.warn('Could not find /player response in the HTML page')
      }
      */

      const nextResponseStr = htmlPage.match(/(?:window\s*\[\s*["']ytInitialData["']\s*\]|ytInitialData)\s*=\s*(\{.+?\});/)?.[1]

      // not fatal if it is missing as we can retrieve it from Innertube ourselves
      if (nextResponseStr) {
        try {
          nextResponse = toEnglish(JSON.parse(nextResponseStr), language)
        } catch (e) {
          console.warn('/next response extracted from the HTML page is invalid JSON', e)
        }
      } else {
        console.warn('Could not find /next response in the HTML page')
      }
    } catch (watchError) {
      console.warn('Falling back to the YT home page for the rest of the session because of:', watchError)

      // Fall back to the home page for the rest of the session/until FreeTube is restarted
      // assuming that getting the watch page captcha once is a sign that it will continue happening
      sessionStorage.setItem('playerHtmlHomepageFallback', '1');

      ({ ytConfig, initialAttestationData, playerId } = await getHTMLPage('https://www.youtube.com', 'home', language))
    }
  }

  const session = await buildSessionFromYtConfig(ytConfig, fetchFunc)

  return {
    ytConfig,
    initialAttestationData,
    session,
    playerId,
    playerResponse,
    nextResponse
  }
}

/**
 * @param {object} ytConfig
 * @param {(input, init) => Promise<Response>} fetchFunc
 */
async function buildSessionFromYtConfig(ytConfig, fetchFunc) {
  const language = await getContentLanguage()
  const context = deepCopy(ytConfig.INNERTUBE_CONTEXT)
  // A kept session can be older than the choice of the language
  context.client.hl = language

  if (context.clickTracking) {
    delete context.clickTracking
  }

  context.client.timeZone ??= Intl.DateTimeFormat().resolvedOptions().timeZone
  context.client.screenDensityFloat ??= 1
  context.client.screenHeightPoints ??= 1440
  context.client.screenPixelDensity ??= 1
  context.client.screenWidthPoints ??= 2560
  context.client.utcOffsetMinutes ??= -Math.floor((new Date()).getTimezoneOffset())
  context.client.memoryTotalKbytes ??= '8000000'

  context.client.mainAppWebInfo ??= {
    graftUrl: Constants.URLS.YT_BASE,
    pwaInstallabilityStatus: 'PWA_INSTALLABILITY_STATUS_UNKNOWN',
    webDisplayMode: 'WEB_DISPLAY_MODE_BROWSER',
    isWebNativeShareAvailable: true
  }

  context.client.configInfo ??= {}
  context.client.configInfo.coldConfigData ??= ytConfig.RAW_COLD_CONFIG_GROUP?.configData
  context.client.configInfo.coldHashData ??= ytConfig.SERIALIZED_COLD_HASH_DATA
  context.client.configInfo.hotHashData ??= ytConfig.SERIALIZED_HOT_HASH_DATA

  context.user = {
    enableSafetyMode: false,
    lockedSafetyMode: false,
  }

  return new Session(
    context, ytConfig.INNERTUBE_API_KEY, ytConfig.INNERTUBE_API_VERSION,
    0, undefined, undefined, undefined, readInEnglish(language, fetchFunc)
  )
}

/**
 * With it YouTube chooses no ads for a video, and so its server does not hold the video back for as long as they would take.
 * From uBlock Origin (uAssets, filters/quick-fixes.txt), look there when the wait is back. Undefined once YouTube refuses it.
 */
let noAdsParams = 'eAFgAQ'

/**
 * @param {string} videoId
 * @param {number} signatureTimestamp
 * @param {string} poToken
 * @param {string | undefined} [clientOverride]
 */
function createPlayerRequestBody(videoId, signatureTimestamp, poToken, clientOverride) {
  return {
    videoId,
    params: noAdsParams,
    racyCheckOk: true,
    contentCheckOk: true,
    playbackContext: {
      contentPlaybackContext: {
        vis: 0,
        splay: false,
        lactMilliseconds: '-1',
        signatureTimestamp
      }
    },
    serviceIntegrityDimensions: {
      poToken
    },
    client: clientOverride
  }
}

/**
 * @param {string} videoId
 */
function createWatchNextRequestBody(videoId) {
  return {
    videoId,
    racyCheckOk: true,
    contentCheckOk: true,
    playbackContext: {
      vis: 0,
      lactMilliseconds: '-1'
    }
  }
}

/**
 * @param {string} id
 * @param {boolean} [withAccount] false: YouTube refuses the files of the account
 * @param {boolean} [withPage] false: only the files are wanted, nothing that stands beside the video
 * @returns {Promise<{
 *   info: import('youtubei.js').YT.VideoInfo,
 *   poToken: string | undefined,
 *   clientInfo: {
 *     clientName: number,
 *     clientVersion: string,
 *     osName: string,
 *     osVersion: string
 *   },
 *   adEndTimeUnixMs: number,
 *   signatureTimestamp: number,
 *   recommendedVideos?: object[],
 *   likeStatus?: string,
 *   offeredVideo?: { videoId: string, title: string, author: string } | null
 * }>} the last three only with the account
 */
export async function getLocalVideoInfo(id, withAccount = isAccountAllowed(), withPage = true) {
  return await askWithSession((kept) => requestVideoInfo(id, kept, withAccount, withPage))
}

/**
 * @param {string} id
 * @param {object | null} kept from `kept-session.js`
 * @param {boolean} withAccount
 * @param {boolean} withPage
 * @returns {ReturnType<typeof getLocalVideoInfo>}
 */
async function requestVideoInfo(id, kept, withAccount, withPage) {
  let responseTime
  let totalAdTimeMilliseconds = 0

  const fetchFunc = async (input, init) => {
    if (!(input.url?.startsWith('https://www.youtube.com/youtubei/v1/player'))) {
      return fetch(input, init)
    }

    const response = await fetch(input, init)
    const responseText = await response.text()

    responseTime = Date.now()

    const json = JSON.parse(responseText)

    totalAdTimeMilliseconds = extractTotalAdTimeMilliseconds(json)

    // Need to return a new response object, as you can only read the response body once.
    return new Response(responseText, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers
    })
  }

  // Who is signed in gets the video with the account: YouTube often takes the others for robots
  const account = store.getters.getPlayWithAccount && withAccount && await isSignedIn()
    ? await askAccount(id, withPage).catch(error => console.warn('The account gets no video', error))
    : null
  const answer = account?.answer
  const isFromAccount = !!answer

  // The page of the site is asked for without the account, so only when there is no other way
  const htmlExtracts = isFromAccount && (account.page || !withPage)
    ? null
    : kept
      ? { session: await buildSessionFromYtConfig(kept.ytConfig, fetchFunc), playerId: kept.playerId }
      : await getWatchHTMLWatchPage(id, fetchFunc, false)
  responseTime = Date.now()

  // If we found the player ID in the HTML we can pass it in to save one request inside Player.create()
  const player = account?.player ?? await createPlayer(htmlExtracts.playerId)
  const session = htmlExtracts?.session ?? await createSession()

  // based on the videoId, and only for the session without the account
  let contentPoToken

  // A session that only the account has used so far has no proof of the browser yet
  const attestation = kept ? kept.attestation : htmlExtracts?.initialAttestationData
  if (!isFromAccount) {
    try {
      if (attestation) {
        contentPoToken = player.po_token = await window.ftElectron.generatePoToken(
          id,
          JSON.stringify(session.context),
          JSON.stringify(attestation),
          JSON.stringify(kept?.ytConfig ?? htmlExtracts.ytConfig)
        )
        if (kept) { kept.attestation = undefined }
      } else {
        contentPoToken = player.po_token = await window.ftElectron.mintPoToken(id)
      }
    } catch (error) {
      console.error('Local API, poToken generation failed', error)
      throw error
    }
  }

  if (!kept && htmlExtracts) {
    keepSession({ ytConfig: htmlExtracts.ytConfig, playerId: htmlExtracts.playerId, attestation: isFromAccount ? attestation : undefined })
  }

  let playerResponse
  let nextResponse
  const context = session.context

  if (isFromAccount) {
    playerResponse = { data: answer }
    responseTime = Date.now()
    totalAdTimeMilliseconds = extractTotalAdTimeMilliseconds(answer)
    const page = account.page?.page ?? htmlExtracts?.nextResponse
    if (page) {
      nextResponse = { data: page }
    } else if (withPage) {
      nextResponse = await session.actions.execute('/next', createWatchNextRequestBody(id))
    }
  } else if (!htmlExtracts.playerResponse && !htmlExtracts.nextResponse) {
    const combinedResponse = await session.actions.execute('/get_watch', {
      playerRequest: createPlayerRequestBody(id, player.signature_timestamp, contentPoToken),
      watchNextRequest: createWatchNextRequestBody(id)
    })

    playerResponse = {
      data: combinedResponse.data.find(response => {
        return response.responseType === 'STREAMING_WATCH_RESPONSE_TYPE_PLAYER_RESPONSE'
      }).playerResponse
    }
    responseTime = Date.now()
    totalAdTimeMilliseconds = extractTotalAdTimeMilliseconds(playerResponse.data)

    nextResponse = {
      data: combinedResponse.data.find(response => {
        return response.responseType === 'STREAMING_WATCH_RESPONSE_TYPE_WATCH_NEXT_RESPONSE'
      }).watchNextResponse
    }
  } else {
    if (htmlExtracts.playerResponse) {
      totalAdTimeMilliseconds = extractTotalAdTimeMilliseconds(htmlExtracts.playerResponse)

      playerResponse = { data: htmlExtracts.playerResponse }
    } else {
      const requestBody = createPlayerRequestBody(id, player.signature_timestamp, contentPoToken)
      playerResponse = await session.actions.execute('/player', requestBody)
    }

    if (htmlExtracts.nextResponse) {
      nextResponse = { data: htmlExtracts.nextResponse }
    } else {
      const requestBody = createWatchNextRequestBody(id)
      nextResponse = await session.actions.execute('/next', requestBody)
    }
  }

  if (!isFromAccount && noAdsParams && ['UNPLAYABLE', 'ERROR'].includes(playerResponse.data.playabilityStatus?.status)) {
    const params = noAdsParams
    noAdsParams = undefined
    const usual = await session.actions.execute('/player', createPlayerRequestBody(id, player.signature_timestamp, contentPoToken))
    if (usual.data.playabilityStatus?.status === 'OK') { playerResponse = usual } else { noAdsParams = params }
  }

  if (
    !isFromAccount &&
    playerResponse?.data &&
    (playerResponse.data.videoDetails?.isLive ||
    playerResponse.data.videoDetails?.isPostLiveDvr) &&
    !playerResponse.data.videoDetails?.isUpcoming &&
    !playerResponse.data.streamingData?.hlsManifestUrl
  ) {
    const mwebRequestBody = createPlayerRequestBody(id, player.signature_timestamp, contentPoToken, 'MWEB')

    const fields = 'streamingData,playabilityStatus,adSlots'
    const mwebPlayerResponse = await session.actions.execute(`/player?$fields=${fields}`, mwebRequestBody)

    Object.assign(playerResponse.data, mwebPlayerResponse.data)
  }

  const cpn = Utils.generateRandomString(16)

  const info = new YT.VideoInfo([playerResponse, nextResponse], session.actions, cpn)
  if (account?.page?.likes) { info.basic_info.like_count = account.page.likes }

  // Some time would be used for parsing and maybe additional requests so end time should be calculated sooner to reduce actual waiting time
  // Legacy format requires this
  const adEndTimeUnixMs = responseTime + totalAdTimeMilliseconds

  let { clientName, clientVersion, osName, osVersion } = context.client

  let hasTrailer = info.has_trailer
  let trailerIsAgeRestricted = info.getTrailerInfo() === null

  if (
    ((info.playability_status.status === 'UNPLAYABLE' || info.playability_status.status === 'LOGIN_REQUIRED') &&
      info.playability_status.reason === 'Sign in to confirm your age') ||
    (hasTrailer && trailerIsAgeRestricted)
  ) {
    try {
      const webEmbeddedInnertube = await createInnertube({ clientType: ClientType.WEB_EMBEDDED })
      webEmbeddedInnertube.session.context.client.visitorData = context.client.visitorData

      const videoId = hasTrailer && trailerIsAgeRestricted ? info.playability_status.error_screen.video_id : id

      // getBasicInfo needs the signature timestamp (sts) from inside the player
      webEmbeddedInnertube.session.player = player

      const bypassedInfo = await webEmbeddedInnertube.getBasicInfo(videoId, { client: 'WEB_EMBEDDED', po_token: contentPoToken })

      if (bypassedInfo.playability_status.status === 'OK' && bypassedInfo.streaming_data) {
        info.playability_status = bypassedInfo.playability_status
        info.streaming_data = bypassedInfo.streaming_data
        info.basic_info.start_timestamp = bypassedInfo.basic_info.start_timestamp
        info.basic_info.duration = bypassedInfo.basic_info.duration
        info.captions = bypassedInfo.captions
        info.storyboards = bypassedInfo.storyboards

        hasTrailer = false
        trailerIsAgeRestricted = false;

        ({ clientName, clientVersion, osName, osVersion } = webEmbeddedInnertube.session.context.client)
      }
    } catch (error) {
      console.warn('WEB_EMBEDDED fallback errored, using the original response instead', error)
    }
  }

  const clientInfo = {
    clientName: Constants.CLIENT_NAME_IDS[clientName],
    clientVersion,
    osName,
    osVersion
  }

  if ((info.playability_status.status === 'UNPLAYABLE' && (!hasTrailer || trailerIsAgeRestricted)) ||
    info.playability_status.status === 'LOGIN_REQUIRED') {
    return { info, poToken: undefined, clientInfo }
  }

  if (hasTrailer && info.playability_status.status !== 'OK') {
    const trailerInfo = info.getTrailerInfo()

    const htmlExtracts = await getWatchHTMLWatchPage(trailerInfo.basic_info.id, fetchFunc, true)

    try {
      contentPoToken = await window.ftElectron.generatePoToken(
        trailerInfo.basic_info.id,
        JSON.stringify(htmlExtracts.session.context),
        JSON.stringify(htmlExtracts.initialAttestationData),
        JSON.stringify(htmlExtracts.ytConfig)
      )

      player.po_token = contentPoToken
    } catch (error) {
      console.error('Local API, poToken generation failed', error)
      throw error
    }

    // don't override the timestamp of when the video will premiere for upcoming videos
    if (info.playability_status.status !== 'LIVE_STREAM_OFFLINE') {
      info.basic_info.start_timestamp = trailerInfo.basic_info.start_timestamp
    }

    info.playability_status = trailerInfo.playability_status
    info.streaming_data = trailerInfo.streaming_data
    info.basic_info.duration = trailerInfo.basic_info.duration
    info.captions = trailerInfo.captions
    info.storyboards = trailerInfo.storyboards
    info.player_config = trailerInfo.player_config
  }

  if (info.streaming_data) {
    await (isFromAccount ? unlockAddresses(info.streaming_data, player) : decipherFormats(info.streaming_data.formats, player))

    if (info.streaming_data.server_abr_streaming_url) {
      info.streaming_data.server_abr_streaming_url = await player.decipher(info.streaming_data.server_abr_streaming_url)
    }

    if (info.streaming_data.dash_manifest_url) {
      info.streaming_data.dash_manifest_url = await decipherManifestUrl(
        info.streaming_data.dash_manifest_url,
        player,
        contentPoToken,
        true
      )
    }

    if (info.streaming_data.hls_manifest_url) {
      info.streaming_data.hls_manifest_url = await decipherManifestUrl(
        info.streaming_data.hls_manifest_url,
        player,
        contentPoToken,
        false
      )
    }
  }

  if (info.captions?.caption_tracks) {
    for (const captionTrack of info.captions.caption_tracks) {
      const url = new URL(captionTrack.base_url)

      if (!isFromAccount) {
        url.searchParams.set('potc', '1')
        url.searchParams.set('pot', contentPoToken)
        url.searchParams.set('c', clientName)
      }

      // Remove &xosf=1 as it adds `position:63% line:0%` to the subtitle lines
      // placing them in the top right corner
      url.searchParams.delete('xosf')

      captionTrack.base_url = url.toString()
    }
  }

  return {
    info,
    isFromAccount,
    poToken: contentPoToken,
    clientInfo,
    adEndTimeUnixMs,
    signatureTimestamp: player.signature_timestamp,
    recommendedVideos: account?.page?.recommendedVideos,
    likeStatus: account?.page?.likeStatus,
    offeredVideo: account?.page?.next,
  }
}

/** @param {string} [playerId] of YouTube's player, which unlocks the addresses of the files */
function createPlayer(playerId) {
  return Player.create(new PlayerCache(), (input, init) => fetch(input, init), undefined, playerId)
}

const PLAYER_ID = 'playerId'
const HOUR = 60 * 60 * 1000

/**
 * @param {string} id
 * @param {boolean} withPage
 * @returns {Promise<{player: Player, answer: object, page: Awaited<ReturnType<typeof getWatchPage>> | null} | null>}
 */
async function askAccount(id, withPage) {
  // Without the page of the site it takes a request of its own to learn which player YouTube uses now
  const known = JSON.parse(localStorage.getItem(PLAYER_ID) ?? 'null')
  const player = await createPlayer(known && Date.now() - known.at < HOUR ? known.id : undefined)
  if (player.player_id !== known?.id || Date.now() - known.at >= HOUR) { localStorage.setItem(PLAYER_ID, JSON.stringify({ id: player.player_id, at: Date.now() })) }

  const [answer, page] = await Promise.all([
    loadWithAccount(id, player.signature_timestamp, noAdsParams),
    withPage && getWatchPage(id).catch(error => console.warn('The account gets no page of the video', error))
  ])
  // The chat of a live stream comes only with the page of the site
  return answer && { player, answer, page: (!answer.videoDetails?.isLive && page) || null }
}

/**
 * @type {object}
 */
function extractTotalAdTimeMilliseconds(json) {
  let totalAdTimeMilliseconds = 0

  if (Array.isArray(json.adSlots)) {
    for (const adSlot of json.adSlots) {
      if (adSlot.adSlotRenderer?.adSlotMetadata?.triggerEvent === 'SLOT_TRIGGER_EVENT_BEFORE_CONTENT') {
        const instreamVideoAdRenderer = adSlot.adSlotRenderer.fulfillmentContent?.fulfilledLayout?.playerBytesAdLayoutRenderer
          ?.renderingContent?.instreamVideoAdRenderer

        if (instreamVideoAdRenderer) {
          if (typeof instreamVideoAdRenderer.skipOffsetMilliseconds === 'number') {
            totalAdTimeMilliseconds += instreamVideoAdRenderer.skipOffsetMilliseconds
          } else if (instreamVideoAdRenderer.playerVars) {
            const match = instreamVideoAdRenderer.playerVars.match(/length_seconds=([\d.]+)/)

            if (match) {
              totalAdTimeMilliseconds += parseFloat(match[1]) * 1000
            }
          }
        }
      }
    }
  }

  return totalAdTimeMilliseconds
}

// I know `type & type` is typescript syntax and not valid jsdoc but I couldn't get @extends or @augments to work

/**
 * @typedef {object} _LocalFormat
 * @property {string} freeTubeUrl deciphered streaming URL, stored in a custom property so the DASH manifest generation doesn't break
 *
 * @typedef {Misc.Format & _LocalFormat} LocalFormat
 */

/**
 * @param {Misc.Format[]} formats
 * @param {import('youtubei.js').Player} player
 */
async function decipherFormats(formats, player) {
  for (const format of formats) {
    // toDash deciphers the format again, so if we overwrite the original URL,
    // it breaks because the n param would get deciphered twice and then be incorrect
    format.freeTubeUrl = await format.decipher(player)
  }
}

/**
 * @param {string} url
 * @param {import('youtubei.js').Player} player
 * @param {string} poToken
 * @param {boolean} isDash
 */
async function decipherManifestUrl(url, player, poToken, isDash) {
  const urlObject = new URL(url)

  if (urlObject.searchParams.size > 0) {
    if (poToken) { urlObject.searchParams.set('pot', poToken) }

    if (isDash) {
      urlObject.searchParams.set('mpd_version', '7')
    }

    return await player.decipher(urlObject.toString())
  }

  const pathPrefix = isDash ? '/api/manifest/dash' : '/api/manifest/hls_variant'

  // Convert path params to query params
  const pathParts = urlObject.pathname
    .replace(pathPrefix, '')
    .split('/')
    .filter(part => part.length > 0)

  urlObject.pathname = pathPrefix

  for (let i = 0; i + 1 < pathParts.length; i += 2) {
    urlObject.searchParams.set(pathParts[i], decodeURIComponent(pathParts[i + 1]))
  }

  // decipher
  const deciphered = await player.decipher(urlObject.toString())

  // convert query parameters back to path parameters
  const decipheredUrlObject = new URL(deciphered)

  for (const [key, value] of decipheredUrlObject.searchParams) {
    decipheredUrlObject.pathname += `/${key}/${encodeURIComponent(value)}`
  }

  decipheredUrlObject.search = ''
  if (poToken) { decipheredUrlObject.pathname += `/pot/${encodeURIComponent(poToken)}` }

  if (isDash) {
    decipheredUrlObject.pathname += '/mpd_version/7'
  }

  return decipheredUrlObject.toString()
}

/**
 * @param {import('youtubei.js').YTNodes.Playlist} playlist
 */
function parseLocalListPlaylist(playlist) {
  let internalChannelName
  let internalChannelId = null

  if (playlist.author && (playlist.author.id !== 'N/A' && playlist.author.name !== 'N/A')) {
    if (playlist.author instanceof Misc.Text) {
      internalChannelName = playlist.author.text
    } else {
      internalChannelName = playlist.author.name
      internalChannelId = playlist.author.id
    }
  } else if (playlist.author?.name) {
    // auto-generated album playlists don't have an author
    // so in search results, the author text is "Playlist" and doesn't have a link or channel ID
    internalChannelName = playlist.author.name
  }

  /** @type {import('youtubei.js').YTNodes.PlaylistVideoThumbnail} */
  const thumbnailRenderer = playlist.thumbnail_renderer
  const isCourse = playlist.thumbnail_overlays.some(overlay => overlay.icon_type === 'COURSE')
  const isAlbum = playlist.thumbnail_overlays.some(overlay => overlay.icon_type === 'MUSIC')
  return {
    type: 'playlist',
    dataSource: 'local',
    title: playlist.title.text,
    thumbnail: thumbnailRenderer ? thumbnailRenderer.thumbnail[0].url : playlist.thumbnails[0].url,
    channelName: internalChannelName,
    channelId: internalChannelId,
    playlistId: playlist.id,
    videoCount: extractNumberFromString(playlist.video_count.text),
    isCourse,
    isAlbum,
  }
}

/**
 * @param {YT.Search} response
 */
function handleSearchResponse(response) {
  if (!response.results) {
    return {
      results: [],
      continuationData: null,
    }
  }

  const resultsWithValidTypes = response.results
    .filter((item) => {
      return item.type === 'Video' || item.type === 'Channel' || item.type === 'Playlist' || item.type === 'LockupView'
    })
  const results = resultsWithValidTypes
    .map((item) => parseListItem(item))
    .filter((item) => item)

  return {
    results,
    // check the length of the results, as there can be continuations for things that we've filtered out, which we don't want
    continuationData: response.has_continuation && results.length > 0 ? response : null,
  }
}

/**
 * @param {import('youtubei.js').YTNodes.PlaylistVideo|import('youtubei.js').YTNodes.ReelItem|import('youtubei.js').YTNodes.LockupView|import('youtubei.js').YTNodes.ShortsLockupView} video
 */
function parsePlaylistVideo(video) {
  if (video.type === 'ReelItem') {
    /** @type {import('youtubei.js').YTNodes.ReelItem} */
    const short = video

    return {
      type: 'video',
      videoId: short.id,
      title: short.title.text?.trim(),
      viewCount: parseLocalSubscriberCount(short.views.text),
      lengthSeconds: ''
    }
  } else if (video.type === 'ShortsLockupView') {
    /** @type {import('youtubei.js').YTNodes.ShortsLockupView} */
    const shortsLockupView = video

    let viewCount = null

    // the accessiblity text is the only place with the view count
    if (shortsLockupView.accessibility_text) {
      // the `.*\s+` at the start of the regex, ensures we match the last occurence
      // just in case the video title also contains that pattern
      const match = shortsLockupView.accessibility_text.match(/.*\s+(\d+(?:[,.]\d+)?\s?(?:[BKMbkm]|thousand|[bm]illion)?|no)\s+views?/)

      if (match) {
        const count = match[1]

        // as it's rare that a video has no views,
        // checking the length allows us to avoid running toLowerCase unless we have to
        if (count.length === 2 && count === 'no') {
          viewCount = 0
        } else {
          const views = parseLocalSubscriberCount(count)

          if (!isNaN(views)) {
            viewCount = views
          }
        }
      }
    }

    return {
      type: 'video',
      videoId: shortsLockupView.on_tap_endpoint.payload.videoId,
      title: shortsLockupView.overlay_metadata.primary_text.text?.trim(),
      viewCount,
      lengthSeconds: ''
    }
  } else if (video.type === 'LockupView') {
    return parseLockupView(video)
  } else {
    /** @type {import('youtubei.js').YTNodes.PlaylistVideo} */
    const video_ = video

    let viewCount = null

    const viewsText = video_.video_info.runs?.find(run => isViewCountText(run.text))?.text

    if (viewsText) {
      const views = parseLocalSubscriberCount(viewsText)
      if (!isNaN(views)) {
        viewCount = views
      }
    }

    let publishedText
    // normal videos have 3 text runs with the last one containing the published date
    // OR no runs and just text with the published date (if the view count is missing)
    // live videos have 2 text runs with the number of people watching
    // upcoming either videos don't have any info text or the number of people waiting,
    // but we have the premiere date for those, so we don't need the published date

    if (!video_.is_upcoming && !video_.is_live) {
      const hasRuns = !!video_.video_info.runs

      if (hasRuns && video_.video_info.runs.length === 3) {
        publishedText = video_.video_info.runs[2].text
      } else if (!hasRuns && video_.video_info.text) {
        publishedText = video_.video_info.text
      }
    }

    const published = calculatePublishedDate(
      publishedText,
      video_.is_live,
      video_.is_upcoming,
      video_.upcoming
    )

    return {
      type: 'video',
      videoId: video_.id,
      title: video_.title.text?.trim(),
      author: video_.author.name,
      authorId: (video_.author?.id != null && video_.author.id !== 'N/A') ? video_.author.id : null,
      viewCount,
      published,
      lengthSeconds: isNaN(video_.duration.seconds) ? '' : video_.duration.seconds,
      liveNow: video_.is_live,
      isUpcoming: video_.is_upcoming,
      premiereDate: video_.upcoming
    }
  }
}

/**
 * @param {(import('youtubei.js').YTNodes.PlaylistVideo|import('youtubei.js').YTNodes.ReelItem|import('youtubei.js').YTNodes.LockupView|import('youtubei.js').YTNodes.ShortsLockupView)[]} videos
 */
export function parseLocalPlaylistVideos(videos) {
  const parsedVideos = []

  for (const video of videos) {
    const parsedVideo = parsePlaylistVideo(video)
    if (parsedVideo != null) {
      parsedVideos.push(parsedVideo)
    }
  }

  return parsedVideos
}

/** @param {import('youtubei.js').YTNodes.Video} video */
function parseLocalListVideo(video) {
  if (
    // When video is passed in via like community post attachment
    video.title?.text === 'This video isn\'t publicly available' ||
    // `BADGE_STYLE_TYPE_MEMBERS_ONLY` is used for both `members only` and `members first` videos
    video.badges.some(badge => badge.style === 'BADGE_STYLE_TYPE_MEMBERS_ONLY')
  ) {
    return null
  }

  let publishedText

  if (video.published != null && !video.published.isEmpty()) {
    publishedText = video.published.text
  }

  const published = calculatePublishedDate(
    publishedText,
    video.is_live,
    video.is_upcoming || video.is_premiere,
    video.upcoming
  )

  let viewCount = null

  if (video.view_count?.text) {
    viewCount = video.view_count.text.toLowerCase() === 'no views' ? 0 : extractNumberFromString(video.view_count.text)
  } else if (video.short_view_count?.text) {
    viewCount = video.short_view_count.text.toLowerCase() === 'no views' ? 0 : parseLocalSubscriberCount(video.short_view_count.text)
  }

  return {
    type: 'video',
    videoId: video.video_id,
    title: video.title.text?.trim(),
    author: video.author.name !== 'N/A' ? video.author.name : undefined,
    authorId: video.author.id !== 'N/A' ? video.author.id : undefined,
    description: video.description,
    viewCount,
    published,
    lengthSeconds: isNaN(video.duration.seconds) ? '' : video.duration.seconds,
    liveNow: video.is_live,
    isUpcoming: video.is_upcoming || video.is_premiere,
    premiereDate: video.upcoming,
    isPremiere: video.is_premiere,
    isMusic: video.thumbnail_overlays.firstOfType(YTNodes.ThumbnailOverlayTimeStatus)?.icon_type === 'MUSIC',
    is4k: video.is_4k,
    is8k: video.badges.some(badge => badge.label === '8K'),
    isNew: video.badges.some(badge => badge.label === 'New'),
    isVr180: video.badges.some(badge => badge.label === 'VR180'),
    isVr360: video.badges.some(badge => badge.label === '360°'),
    is3d: video.badges.some(badge => badge.label === '3D'),
    hasCaptions: video.has_captions
  }
}

const VIEWS_OR_WATCHING_REGEX = /\d+(?:\.\d+)?\s?(?:[bkm]|thousand|[bm]illion)?\s(?:views?|watching|waiting)/i
const VIEWS_IN_NUMBER_ONLY = /^\d+(\.\d)?[bkm]?$/i
const PREMIERES_TIME_REGEX = /^(premieres|scheduled for) /i
// Sometimes got `Streamed N (unit) ago`
const PUBLISH_TIME_REGEX = /^(streamed\s)?\d+\s?\w+?\sago/i

/**
 * @param {string | undefined} text
 */
function isViewCountText(text) {
  if (typeof text !== 'string') { return false }

  return VIEWS_OR_WATCHING_REGEX.test(text) || VIEWS_IN_NUMBER_ONLY.test(text)
}

/**
 * @param {string | undefined} text
 */
function isPremieresTimeText(text) {
  if (typeof text !== 'string') { return false }

  return PREMIERES_TIME_REGEX.test(text)
}

/**
 * @param {string | undefined} text
 */
function isPublishTimeText(text) {
  if (typeof text !== 'string') { return false }

  return PUBLISH_TIME_REGEX.test(text)
}

/**
 * @param {import('youtubei.js').YTNodes.LockupView} lockupView
 */
function parseLockupView(lockupView) {
  switch (lockupView.content_type) {
    case 'ALBUM':
    case 'SHOW':
    case 'PLAYLIST':
    case 'COURSE':
    case 'PODCAST': {
      const thumbnailOverlayBadgeView = lockupView.content_image.primary_thumbnail.overlays
        .find(overlay => overlay.is(YTNodes.ThumbnailOverlayBadgeView))

      const playlistId = lockupView.content_id

      // Filter out mixes without playlist pages (we don't support watch page-only mixes)
      // https://wiki.archiveteam.org/index.php/YouTube/Technical_details#Playlists
      if (playlistId.startsWith('RD') && !playlistId.startsWith('RDCL')) {
        return null
      }

      let channelName
      let channelId
      const maybeChannelText = lockupView.metadata?.metadata?.metadata_rows?.[0]?.metadata_parts?.[0]?.text

      if (maybeChannelText && maybeChannelText.endpoint?.metadata.page_type === 'WEB_PAGE_TYPE_CHANNEL') {
        if (maybeChannelText.text !== 'Playlist') { channelName = maybeChannelText.text }
        channelId = maybeChannelText.endpoint.payload.browseId
      }

      const isCourse = lockupView.content_type === 'COURSE' || thumbnailOverlayBadgeView.badges.some(e => e.icon_name === 'COURSE')
      const isAlbum = lockupView.content_type === 'ALBUM' || thumbnailOverlayBadgeView.badges.some(e => e.icon_name === 'music')
      const isShow = lockupView.content_type === 'SHOW'

      return {
        type: 'playlist',
        dataSource: 'local',
        playlistId,
        title: lockupView.metadata.title.text,
        thumbnail: lockupView.content_image.primary_thumbnail.image[0].url,
        channelName,
        channelId,
        videoCount: extractNumberFromString(thumbnailOverlayBadgeView.badges[0].text),
        isPodcast: lockupView.content_type === 'PODCAST',
        isAlbum,
        isCourse,
        isShow,
      }
    }
    case 'SHORT':
    case 'STATION':
    case 'VIDEO': {
      const isStation = lockupView.content_type === 'STATION'
      let publishedText
      let lengthSeconds = ''
      let liveNow = false
      let isUpcoming = false
      let isPremiere = false
      let isMusic = false
      let premiereDate

      const isMemberOnly = lockupView.metadata.metadata?.metadata_rows.some(row => {
        return row.badges.some(badge => badge.style === 'BADGE_MEMBERS_ONLY')
      })
      if (isMemberOnly) {
        return null
      }

      /** @type {YTNodes.ThumbnailBottomOverlayView | undefined } */
      const thumbnailBottomOverlayView = lockupView.content_image?.overlays?.firstOfType(YTNodes.ThumbnailBottomOverlayView) ??
        lockupView.content_image?.primary_thumbnail?.overlays?.firstOfType(YTNodes.ThumbnailBottomOverlayView)

      if (thumbnailBottomOverlayView) {
        if (thumbnailBottomOverlayView.badges.some(badge => badge.badge_style === 'THUMBNAIL_OVERLAY_BADGE_STYLE_LIVE')) {
          liveNow = true
          isPremiere = thumbnailBottomOverlayView.badges.some(badge => badge.text === 'PREMIERE')
        } else if (thumbnailBottomOverlayView.badges.some(badge => badge.text?.toLowerCase() === 'upcoming')) {
          isUpcoming = true

          for (const row of lockupView.metadata.metadata.metadata_rows) {
            const foundText = row.metadata_parts?.find(part => isPremieresTimeText(part.text?.text))?.text?.text
            if (foundText != null) {
              premiereDate = new Date(foundText)
              break
            }
          }
        } else {
          const durationBadge = thumbnailBottomOverlayView.badges.find(badge => /^[\d:,]+$/.test(badge.text))

          if (durationBadge) {
            lengthSeconds = Utils.timeToSeconds(durationBadge.text)
          }

          if (lockupView.metadata.metadata?.metadata_rows != null) {
            for (const row of lockupView.metadata.metadata.metadata_rows) {
              const foundText = row.metadata_parts?.find(part => isPublishTimeText(part.text?.text))?.text?.text
              if (foundText != null) {
                publishedText = foundText
                break
              }
            }
          }
        }

        if (thumbnailBottomOverlayView.badges.some(badge => badge.icon_name === 'MUSIC')) {
          isMusic = true
        }
      }

      let viewCount = null
      if (lockupView.metadata.metadata?.metadata_rows != null) {
        for (const row of lockupView.metadata.metadata.metadata_rows) {
          const foundText = row.metadata_parts?.find(part => {
            return isViewCountText(part.text?.text)
          })?.text?.text

          if (foundText != null) {
            const views = parseLocalSubscriberCount(foundText)

            if (!isNaN(views)) {
              viewCount = views
            }
            break
          }
        }
      }

      const maybeAuthorText = lockupView.metadata.metadata?.metadata_rows[0].metadata_parts?.[0].text?.text
      let author
      if (maybeAuthorText && !isViewCountText(maybeAuthorText) && !isPremieresTimeText(maybeAuthorText)) {
        author = maybeAuthorText
      }

      // I think this is only used for stations at the moment
      if (author == null) {
        author = lockupView.metadata?.metadata?.metadata_rows?.[0]?.metadata_parts?.[0]?.avatar_stack?.text?.text
      }

      return {
        type: 'video',
        videoId: lockupView.content_id,
        title: lockupView.metadata.title.text?.trim(),
        author,
        authorId: lockupView.metadata.image?.renderer_context?.command_context?.on_tap?.payload.browseId,
        viewCount,
        published: calculatePublishedDate(publishedText, liveNow, isUpcoming, premiereDate),
        lengthSeconds,
        liveNow,
        isUpcoming,
        isStation,
        isPremiere,
        isMusic,
        premiereDate
      }
    }
    case 'MOVIE': {
      let lengthSeconds = ''
      let authorId
      let author

      /** @type {YTNodes.ThumbnailBottomOverlayView | undefined } */
      const thumbnailBottomOverlayView = lockupView.content_image?.overlays?.firstOfType(YTNodes.ThumbnailBottomOverlayView) ??
        lockupView.content_image?.primary_thumbnail?.overlays?.firstOfType(YTNodes.ThumbnailBottomOverlayView)

      if (thumbnailBottomOverlayView) {
        const durationBadge = thumbnailBottomOverlayView.badges.find(badge => /^[\d:,]+$/.test(badge.text))

        if (durationBadge) {
          lengthSeconds = Utils.timeToSeconds(durationBadge.text)
        }
      }

      if (lockupView.metadata.image.is(YTNodes.DecoratedAvatarView)) {
        const decoratedAvatarView = lockupView.metadata.image

        const potentialAuthor = decoratedAvatarView.a11y_label.replace(/go to channel/i, '').trim()

        // If the replace call above didn't work, YouTube probably changed the format so we shouldn't use the text
        if (potentialAuthor !== decoratedAvatarView.a11y_label) {
          author = potentialAuthor
        }

        if (author && decoratedAvatarView.renderer_context.command_context?.on_tap?.metadata.page_type === 'WEB_PAGE_TYPE_CHANNEL') {
          authorId = decoratedAvatarView.renderer_context.command_context.on_tap.payload.browseId
        }
      }

      return {
        type: 'video',
        videoId: lockupView.content_id,
        title: lockupView.metadata.title.text?.trim(),
        lengthSeconds,
        author,
        authorId,
        isLive: false,
        isUpcoming: false
      }
    }
    default:
      console.warn(`Unknown lockup content type: ${lockupView.content_type}`, lockupView)
      return null
  }
}

/** @param {import('youtubei.js').Helpers.YTNode} item */
function parseListItem(item) {
  switch (item.type) {
    case 'Video':
      return parseLocalListVideo(item)
    case 'Channel': {
      /** @type {import('youtubei.js').YTNodes.Channel} */
      const channel = item

      // see upstream TODO: https://github.com/LuanRT/YouTube.js/blob/main/src/parser/classes/Channel.ts#L33

      // the response can be the new or old one, so we currently need to handle both here
      let subscribers = null
      let videos = null
      let handle = null
      if (channel.subscriber_count.text?.startsWith('@')) {
        handle = channel.subscriber_count.text

        if (!channel.video_count.isEmpty()) {
          subscribers = parseLocalSubscriberCount(channel.video_count.text)
        }
      } else {
        videos = extractNumberFromString(channel.video_count.text)

        if (!channel.subscriber_count.isEmpty()) {
          subscribers = parseLocalSubscriberCount(channel.subscriber_count.text)
        }
      }

      return {
        type: 'channel',
        dataSource: 'local',
        thumbnail: channel.author.best_thumbnail?.url.replace(/^\/\//, 'https://'),
        name: channel.author.name,
        id: channel.author.id,
        subscribers,
        videos,
        handle,
        descriptionShort: channel.description_snippet.text
      }
    }
    case 'Playlist':
      return parseLocalListPlaylist(item)
    case 'LockupView':
      return parseLockupView(item)
  }
}

/**
 * @param {(Misc.TextRun|Misc.EmojiRun)[]} runs
 * @param {number} emojiSize
 * @param {{looseChannelNameDetection: boolean}} options
 */
export function parseLocalTextRuns(runs, emojiSize = 16, options = { looseChannelNameDetection: false }) {
  if (!Array.isArray(runs)) {
    throw new Error('not an array of text runs')
  }

  const timestampRegex = /^(?:\d+:){1,2}\d+$/
  const spacesBeforeRegex = /^\s+/
  const spacesAfterRegex = /\s+$/
  const parsedRuns = []

  for (const run of runs) {
    // may contain HTML, so we need to escape it, as we don't render unwanted HTML
    // example: https://youtu.be/Hh_se2Zqsdk (see pinned comment)
    const text = escapeHTML(run.text)

    if (run instanceof Misc.EmojiRun) {
      const { emoji } = run

      // empty array if video creator removes a channel emoji so we ignore.
      // eg: pinned comment here https://youtu.be/v3wm83zoSSY
      if (emoji.image.length > 0) {
        let altText

        if (emoji.is_custom) {
          if (emoji.shortcuts.length > 0) {
            altText = emoji.shortcuts[0]
          } else if (emoji.search_terms.length > 0) {
            altText = emoji.search_terms.join(', ')
          } else {
            altText = 'Custom emoji'
          }
        } else {
          altText = text
        }

        // lazy load the emoji image so it doesn't delay rendering of the text
        // by defining a height and width, that space is reserved until the image is loaded
        // that way we avoid layout shifts when it loads
        parsedRuns.push(`<img src="${emoji.image[0].url}" alt="${altText}" width="${emojiSize}" height="${emojiSize}" loading="lazy" style="vertical-align: middle">`)
      }
    } else {
      const { bold, italics, strikethrough, endpoint } = run

      if (endpoint) {
        switch (endpoint.metadata.page_type) {
          case 'WEB_PAGE_TYPE_WATCH':
            if (timestampRegex.test(text)) {
              parsedRuns.push(text)
            } else {
              parsedRuns.push(`https://www.youtube.com${endpoint.metadata.url}`)
            }
            break
          case 'WEB_PAGE_TYPE_CHANNEL': {
            // Descriptions show channel mentions as a chip whose text is "/ @handle"
            // drop the leading slash so that only the @handle is displayed
            const linkText = text.trim().replace(/^\/\s*/, '')

            // In comments, mention can be `@Channel Name` (not handle, but name)
            if (CHANNEL_HANDLE_REGEX.test(linkText) || options.looseChannelNameDetection) {
              // Note that in regex `\s` must be used since the text contain non-default space (the half-width space char when we press spacebar)
              const spacesBefore = (spacesBeforeRegex.exec(text) || [''])[0]
              const spacesAfter = (spacesAfterRegex.exec(text) || [''])[0]
              parsedRuns.push(`${spacesBefore}<a href="https://www.youtube.com/channel/${endpoint.payload.browseId}">${linkText}</a>${spacesAfter}`)
            } else {
              parsedRuns.push(`https://www.youtube.com${endpoint.metadata.url}`)
            }
            break
          }
          case 'WEB_PAGE_TYPE_PLAYLIST':
          case 'WEB_PAGE_TYPE_SHORTS':
            parsedRuns.push(`https://www.youtube.com${endpoint.metadata.url}`)
            break
          case 'WEB_PAGE_TYPE_BROWSE':
            parsedRuns.push(`<a href="https://www.youtube.com${endpoint.metadata.url}">${text}</a>`)
            break
          case 'WEB_PAGE_TYPE_UNKNOWN':
          default: {
            const url = new URL((endpoint.dialog?.type === 'ConfirmDialog' && endpoint.dialog.confirm_button.endpoint.payload.url) || endpoint.payload.url)
            const redirectTarget = getYouTubeRedirectTarget(url)
            if (redirectTarget != null) {
              // remove utm tracking parameters
              const realURL = new URL(redirectTarget)
              let urlChanged = false

              TRACKING_PARAM_NAMES.forEach((paramName) => {
                if (!realURL.searchParams.has(paramName)) { return }

                realURL.searchParams.delete(paramName)
                urlChanged = true
              })

              // `searchParams.delete` changes query string unnecessarily
              // Using original unless there is any change
              parsedRuns.push(urlChanged ? realURL.toString() : redirectTarget)
            } else {
              // this is probably a special YouTube URL like http://www.youtube.com/approachingnirvana
              parsedRuns.push(endpoint.payload.url)
            }
            break
          }
        }
      } else {
        let formattedText = text
        if (bold) {
          formattedText = `<b>${formattedText}</b>`
        }

        if (italics) {
          formattedText = `<i>${formattedText}</i>`
        }

        if (strikethrough) {
          formattedText = `<s>${formattedText}</s>`
        }

        parsedRuns.push(formattedText)
      }
    }
  }

  return parsedRuns.join('')
}

/**
 * @param {LocalFormat} format
 */
export function mapLocalLegacyFormat(format) {
  return {
    itag: format.itag,
    qualityLabel: format.quality_label,
    fps: format.fps,
    bitrate: format.bitrate,
    mimeType: format.mime_type,
    height: format.height,
    width: format.width,
    url: format.freeTubeUrl
  }
}

/** @param {import('youtubei.js').YTNodes.CompactVideo | import('youtubei.js').YTNodes.LockupView} video */
export function parseLocalWatchNextVideo(video) {
  if (video.is(YTNodes.LockupView)) { return parseLockupView(video) }

  return {
    type: 'video',
    videoId: video.video_id,
    title: video.title.text?.trim(),
    author: video.author.name,
    authorId: video.author.id,
    viewCount: video.view_count == null ? null : extractNumberFromString(video.view_count.text),
    published: calculatePublishedDate(video.published?.isEmpty() ? undefined : video.published?.text, video.is_live, video.is_premiere),
    lengthSeconds: isNaN(video.duration.seconds) ? '' : video.duration.seconds,
    liveNow: video.is_live,
    isUpcoming: video.is_premiere
  }
}

/**
 * @param {string} text
 */
export function parseLocalSubscriberCount(text) {
  const match = text.match(/(\d+)(?:[,.](\d+))?\s?([BKMbkm]|thousand|[bm]illion)\b/)

  if (match) {
    let multiplier = 0

    switch (match[3]) {
      case 'K':
      case 'k':
      case 'thousand':
        multiplier = 3
        break
      case 'M':
      case 'm':
      case 'million':
        multiplier = 6
        break
      case 'B':
      case 'b':
      case 'billion':
        multiplier = 9
        break
    }

    let parsedDecimals
    if (typeof match[2] === 'undefined') {
      parsedDecimals = '0'.repeat(multiplier)
    } else {
      parsedDecimals = match[2].padEnd(multiplier, '0')
    }

    return parseInt(match[1] + parsedDecimals)
  } else {
    return extractNumberFromString(text)
  }
}
