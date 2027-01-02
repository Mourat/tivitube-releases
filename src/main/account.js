import { app, safeStorage, session } from 'electron'
import { readFileSync, rmSync, writeFileSync } from 'fs'
import path from 'path'

import { readCountry } from './country'

/**
 * The YouTube account. The user signs in with a code like on a TV, and the token of such a sign-in
 * works only for YouTube's TV app, so all requests for the account are sent as that app.
 * The token stays in this process, the pages only get the answers.
 */

const YOUTUBE = 'https://www.youtube.com'
const TV_USER_AGENT = 'Mozilla/5.0 (ChromiumStylePlatform) Cobalt/Version'
const CLIENT = {
  clientName: 'TVHTML5',
  clientVersion: '7.20260901.15.00',
  // accountRequest() puts the language of the user there, `to-english.js` reads the answers
  hl: 'en',
  tvAppInfo: { appQuality: 'TV_APP_QUALITY_FULL_ANIMATION', zylonLeftNav: true },
  webpSupport: false,
  animatedWebpSupport: true
}
/** For the history and for videos: this older client takes the `signatureTimestamp` of the web player, the new one has a player of its own */
const OLDER_CLIENT = { clientName: 'TVHTML5', clientVersion: '5.20260901', hl: 'en' }
const OLDER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (DirectFB; Linux x86_64) Cobalt/4.13031-qa (unlike Gecko) Starboard/1',
  'X-Youtube-Client-Name': '7',
  'X-Youtube-Client-Version': OLDER_CLIENT.clientVersion
}
const ALLOWED_ENDPOINTS = [
  'browse',
  'like/like', 'like/removelike', 'like/dislike',
  'subscription/subscribe', 'subscription/unsubscribe',
  'playlist/get_add_to_playlist', 'playlist/create', 'browse/edit_playlist',
  'comment/create_comment', 'comment/create_comment_reply', 'comment/perform_comment_action',
  'reel/reel_watch_sequence', 'reel/reel_item_watch', 'feedback',
  'next', 'player', 'search'
]
/** For new playlists: YouTube refuses them from the TV app, and the site takes no token of a TV sign-in */
const EMBEDDED_CLIENT = { clientName: 'TVHTML5_SIMPLY_EMBEDDED_PLAYER', clientVersion: '2.0', hl: 'en' }
const EMBEDDED_HEADERS = { 'X-Youtube-Client-Name': '85', 'X-Youtube-Client-Version': EMBEDDED_CLIENT.clientVersion }
/** Endpoints that do not work as the newest TV app */
const OTHER_CLIENTS = {
  'playlist/create': [EMBEDDED_CLIENT, EMBEDDED_HEADERS],
  player: [OLDER_CLIENT, OLDER_HEADERS]
}
/** Endpoints that also answer without an account */
const PUBLIC_ENDPOINTS = ['browse', 'next']

/**
 * @typedef {object} Account
 * @property {{client_id: string, client_secret: string}} client
 * @property {string} accessToken
 * @property {string} refreshToken
 * @property {number} expires
 * @property {string} name
 * @property {string} photo
 */

/** @type {Account | null | undefined} undefined until it was read from the disk */
let account
/** @type {Promise<void> | null} */
let refreshing = null
/** Changed by every new sign-in, sign-out and cancel, so that an old sign-in stops waiting */
let signInAttempt = 0
/** @type {(state: ReturnType<typeof getAccountState>) => void} */
let onChange = () => {}
/** Where YouTube sees the connection */
let country = ''

function accountFile() {
  return path.join(app.getPath('userData'), 'account')
}

function getAccount() {
  if (account === undefined) {
    account = null
    try {
      const data = readFileSync(accountFile())
      account = JSON.parse(safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(data) : data.toString())
    } catch (error) {
      if (error.code !== 'ENOENT') { console.error('The saved account could not be read, sign in again', error) }
    }
  }

  return account
}

/** @param {Account | null} newAccount */
function setAccount(newAccount) {
  account = newAccount

  if (account) {
    const text = JSON.stringify(account)
    writeFileSync(accountFile(), safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(text) : text, { mode: 0o600 })
  } else {
    rmSync(accountFile(), { force: true })
  }

  tellPages(getAccountState())
}

/** @param {typeof onChange} listener */
export function onAccountChange(listener) {
  onChange = listener
}

export function getAccountState() {
  const current = getAccount()
  return current
    ? { signedIn: true, name: current.name, photo: current.photo, handle: current.handle, country }
    : { signedIn: false, country }
}

/** @param {{signedIn: boolean, error?: string}} state */
function tellPages(state) {
  onChange({ ...state, country })
}

/**
 * @param {string} url
 * @param {RequestInit} [options]
 */
async function request(url, options = {}) {
  // The session's fetch, as it uses the proxy from the settings
  return await session.defaultSession.fetch(url, {
    credentials: 'omit',
    ...options,
    headers: { 'User-Agent': TV_USER_AGENT, ...options.headers }
  })
}

/**
 * @param {string} url
 * @param {object} body
 * @param {Record<string, string>} [headers]
 */
async function post(url, body, headers) {
  const response = await request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body)
  })
  return { ok: response.ok, status: response.status, data: await response.json().catch(() => ({})) }
}

/** YouTube's own TV page names the app that the user signs in to */
async function getClient() {
  const page = await (await request(`${YOUTUBE}/tv`, { headers: { Referer: `${YOUTUBE}/tv` } })).text()
  const script = page.match(/<script\s+id="base-js"\s+src="([^"]+)"/)?.[1]
  if (!script) { throw new Error('No script on the TV page') }

  const code = await (await request(new URL(script, YOUTUBE).toString())).text()
  const client = code.match(/clientId:"(?<client_id>[^"]+)",[^"]*?:"(?<client_secret>[^"]+)"/)?.groups
  if (!client) { throw new Error('No client id in the TV script') }

  return { ...client }
}

/** @returns {Promise<{code: string, url: string}>} the code the user has to enter on the page */
export async function startSignIn() {
  const attempt = ++signInAttempt
  const client = await getClient()
  const { ok, status, data } = await post(`${YOUTUBE}/o/oauth2/device/code`, {
    client_id: client.client_id,
    scope: 'http://gdata.youtube.com https://www.googleapis.com/auth/youtube-paid-content',
    device_id: crypto.randomUUID(),
    device_model: 'ytlr::'
  })
  if (!ok || !data.user_code) { throw new Error(`No sign-in code: ${status}`) }

  waitForSignIn(attempt, client, data).catch(error => {
    console.error('The sign-in failed', error)
    if (attempt === signInAttempt) { tellPages({ signedIn: false, error: 'failed' }) }
  })

  return { code: data.user_code, url: data.verification_url }
}

export function cancelSignIn() {
  signInAttempt++
}

async function waitForSignIn(attempt, client, { device_code: code, interval, expires_in: expiresIn }) {
  const end = Date.now() + expiresIn * 1000

  while (Date.now() < end) {
    await new Promise(resolve => setTimeout(resolve, interval * 1000))
    if (attempt !== signInAttempt) { return }

    let data
    try {
      ({ data } = await post(`${YOUTUBE}/o/oauth2/token`, {
        ...client,
        code,
        grant_type: 'http://oauth.net/grant_type/device/1.0'
      }))
    } catch {
      // The connection was lost, the code is still good
      continue
    }
    if (attempt !== signInAttempt) { return }

    if (data.access_token) {
      const newAccount = {
        client,
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
        expires: Date.now() + data.expires_in * 1000,
        name: '',
        photo: ''
      }
      Object.assign(newAccount, await getOwner(newAccount.accessToken))
      if (attempt === signInAttempt) { setAccount(newAccount) }
      return
    } else if (data.error === 'slow_down') {
      interval += 5
    } else if (data.error !== 'authorization_pending') {
      tellPages({ signedIn: false, error: data.error === 'access_denied' ? 'denied' : 'expired' })
      return
    }
  }

  tellPages({ signedIn: false, error: 'expired' })
}

/** @param {string} accessToken */
async function getOwner(accessToken) {
  try {
    const { data } = await post(`${YOUTUBE}/youtubei/v1/account/accounts_list?prettyPrint=false`, {
      context: { client: CLIENT },
      accountReadMask: { returnOwner: true, returnBrandAccounts: true, returnPersonaAccounts: false }
    }, { Authorization: `Bearer ${accessToken}` })

    const items = findAll(data, 'accountItem').concat(findAll(data, 'accountItemRenderer'))
    const owner = items.find(item => item.isSelected) ?? items[0]
    return {
      name: getText(owner?.accountName),
      photo: owner?.accountPhoto?.thumbnails?.at(-1)?.url ?? '',
      // The author of the comments of the account
      handle: getText(owner?.channelHandle) || getText(owner?.accountByline)
    }
  } catch (error) {
    console.error('The name of the account could not be read', error)
    return {}
  }
}

function getText(text) {
  return text?.simpleText ?? text?.runs?.[0]?.text ?? ''
}

function findAll(object, key) {
  if (object === null || typeof object !== 'object') { return [] }
  return Object.entries(object).flatMap(([name, value]) => name === key ? [value] : findAll(value, key))
}

export async function signOut() {
  signInAttempt++
  const token = getAccount()?.refreshToken
  setAccount(null)

  if (token) {
    await request(`${YOUTUBE}/o/oauth2/revoke?token=${encodeURIComponent(token)}`, { method: 'POST' })
      .catch(error => console.error('The access could not be revoked', error))
  }
}

async function refreshToken() {
  const current = getAccount()
  const { ok, status, data } = await post(`${YOUTUBE}/o/oauth2/token`, {
    ...current.client,
    refresh_token: current.refreshToken,
    grant_type: 'refresh_token'
  })
  if (account !== current) { return }

  if (ok && data.access_token) {
    // Accounts saved before 0.1.19 have no handle
    const handle = current.handle ?? (await getOwner(data.access_token)).handle
    if (account !== current) { return }
    setAccount({ ...current, handle, accessToken: data.access_token, expires: Date.now() + data.expires_in * 1000 })
  } else if (data.error === 'invalid_grant') {
    // The user removed the access in their Google account
    setAccount(null)
  } else {
    throw new Error(`The access could not be renewed: ${status}`)
  }
}

/** @returns {Promise<Record<string, string>>} */
async function authorization() {
  if (getAccount() && Date.now() > account.expires - 60_000) {
    refreshing ??= refreshToken().finally(() => { refreshing = null })
    await refreshing
  }
  return account ? { Authorization: `Bearer ${account.accessToken}` } : {}
}

/**
 * @param {string} endpoint
 * @param {object} body
 * @param {string | null} [language] of the titles and of everything else in the answer. With null YouTube chooses it
 */
export async function accountRequest(endpoint, body, language = 'en') {
  if (!ALLOWED_ENDPOINTS.includes(endpoint)) { throw new Error(`Not allowed: ${endpoint}`) }

  const headers = await authorization()
  if (!headers.Authorization && !PUBLIC_ENDPOINTS.includes(endpoint)) { throw new Error('Not signed in') }

  const [client, clientHeaders] = OTHER_CLIENTS[endpoint] ?? [CLIENT]
  const { ok, status, data } = await post(`${YOUTUBE}/youtubei/v1/${endpoint}?prettyPrint=false`, {
    ...body,
    context: { client: { ...client, hl: language ?? undefined, gl: app.getLocaleCountryCode() || 'US' } }
  }, { ...headers, ...clientHeaders })
  if (!ok) { throw new Error(`${endpoint} answered ${status}: ${data.error?.message ?? ''}`) }

  const newCountry = readCountry(data.responseContext?.visitorData)
  if (newCountry && newCountry !== country) {
    country = newCountry
    tellPages(getAccountState())
  }

  return data
}

/** The addresses that count a video as watched, for the last videos: @type {Map<string, Promise<object>>} */
const watched = new Map()

/**
 * Adds the video to the history of the account, or moves its position there
 * @param {string} videoId
 * @param {number} from the last reported position in seconds
 * @param {number} to
 * @param {number} length
 * @param {number} signatureTimestamp the version of the player: YouTube answers UNPLAYABLE without it
 */
export async function reportWatched(videoId, from, to, length, signatureTimestamp) {
  const headers = await authorization()
  if (!headers.Authorization) { return }

  if (!watched.has(videoId)) {
    if (watched.size >= 20) { watched.delete(watched.keys().next().value) }
    watched.set(videoId, startWatching(videoId, from, length, signatureTimestamp, headers))
  }

  let tracking
  try {
    tracking = await watched.get(videoId)
  } catch (error) {
    watched.delete(videoId)
    throw error
  }

  await track(tracking.watchtime, {
    cpn: tracking.cpn, len: length, st: from, et: to, cmt: to
  }, headers)
}

async function startWatching(videoId, from, length, signatureTimestamp, headers) {
  const { data } = await post(`${YOUTUBE}/youtubei/v1/player?prettyPrint=false`, {
    videoId,
    contentCheckOk: true,
    racyCheckOk: true,
    playbackContext: { contentPlaybackContext: { html5Preference: 'HTML5_PREF_WANTS', signatureTimestamp } },
    context: { client: OLDER_CLIENT }
  }, { ...headers, ...OLDER_HEADERS })

  const playback = data.playbackTracking?.videostatsPlaybackUrl?.baseUrl
  const watchtime = data.playbackTracking?.videostatsWatchtimeUrl?.baseUrl
  if (!playback || !watchtime) {
    throw new Error(`No history addresses for ${videoId}: ${data.playabilityStatus?.status} ${data.playabilityStatus?.reason ?? ''}`)
  }

  const cpn = crypto.randomUUID().replaceAll('-', '').slice(0, 16)
  await track(playback, { cpn, len: length, cmt: from }, headers)
  return { cpn, watchtime }
}

async function track(baseUrl, parameters, headers) {
  const url = new URL(baseUrl)
  url.protocol = 'https:'
  url.hostname = 'www.youtube.com'
  Object.entries({ ver: 2, ...parameters }).forEach(([key, value]) => url.searchParams.set(key, String(value)))

  const response = await request(url.toString(), { headers })
  if (!response.ok) { throw new Error(`The history answered ${response.status}`) }
}
