import { app, safeStorage, session, shell } from 'electron'
import { readFileSync, rmSync, writeFileSync } from 'fs'
import path from 'path'

import { parseToken, translate } from './voice-over-api'
import { createOrders } from './voice-over-orders'

/**
 * Yandex account for the live voices: Yandex makes new ones only for signed-in people. The person signs in in the
 * browser (OAuth with PKCE), Yandex shows a code there, and the code is typed in the app. The client is the one of
 * github.com/ilyhalight/voice-over-translation: the voice service takes its tokens.
 */

const CLIENT_ID = '1666fbe22f3749c581002a4f97b2592d'
const HOST = 'https://oauth.yandex.ru'
const REDIRECT_URI = `${HOST}/verification_code`

/** @type {{token: string, expires: number, login: string} | null | undefined} undefined until it was read from the disk */
let account
/** The secret of one sign-in: the code works only together with it */
let verifier = ''

function accountFile() {
  return path.join(app.getPath('userData'), 'yandex-account')
}

function getAccount() {
  if (account === undefined) {
    account = null
    try {
      const data = readFileSync(accountFile())
      account = JSON.parse(safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(data) : data.toString())
    } catch (error) {
      if (error.code !== 'ENOENT') { console.error('The saved Yandex account could not be read, sign in again', error) }
    }
  }

  return account && Date.now() < account.expires ? account : null
}

/** The session's fetch, as it uses the proxy from the settings */
function sessionFetch(url, options) {
  return session.defaultSession.fetch(url, options)
}

/** @param {Uint8Array} bytes */
function toBase64Url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}

/** @returns {{signedIn: boolean, login: string}} */
export function getYandexState() {
  const current = getAccount()
  return { signedIn: current !== null, login: current?.login ?? '' }
}

/**
 * Opens the sign-in page in the browser
 * @param {string} [ownClientId] an app that the person registered at Yandex: its page ends with a token, not with a code.
 * For the people whose account Yandex does not let into the app of voice-over-translation.
 */
export async function startYandexSignIn(ownClientId) {
  if (ownClientId) {
    if (!/^[\da-f]{32}$/.test(ownClientId)) { throw new Error('Not a client id') }
    await shell.openExternal(`${HOST}/authorize?response_type=token&force_confirm=1&client_id=${ownClientId}`)
    return
  }

  await shell.openExternal(await createSignInLink())
}

/** @returns {Promise<string>} a page that shows the code. Only the code of the last link works */
export async function createSignInLink() {
  verifier = toBase64Url(crypto.getRandomValues(new Uint8Array(32)))

  const url = new URL(`${HOST}/authorize`)
  url.search = new URLSearchParams({
    response_type: 'code',
    force_confirm: '1',
    code_challenge_method: 'S256',
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    code_challenge: toBase64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))))
  }).toString()
  return url.toString()
}

/**
 * @param {string} code or a token
 * @returns {Promise<boolean>} false: Yandex did not take the code, it is mistyped or too old
 */
export async function finishYandexSignIn(code) {
  const own = parseToken(code)
  if (own) {
    const response = await requestLogin(own.token)
    if (response.status === 401) { return false }
    if (!response.ok) { throw new Error(`Yandex answered ${response.status}`) }

    saveAccount(own.token, own.expiresIn, (await response.json()).login ?? '')
    return true
  }

  const response = await sessionFetch(`${HOST}/token`, {
    method: 'POST',
    credentials: 'omit',
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: CLIENT_ID,
      redirect_uri: REDIRECT_URI,
      code_verifier: verifier,
      code
    })
  })
  const answer = await response.json().catch(() => ({}))
  if (['invalid_grant', 'bad_verification_code'].includes(answer.error)) { return false }
  if (!response.ok || !answer.access_token) { throw new Error(`Yandex answered ${response.status} ${answer.error ?? ''}`) }

  saveAccount(answer.access_token, answer.expires_in ?? 31_536_000, await getLogin(answer.access_token))
  return true
}

function saveAccount(token, expiresIn, login) {
  account = { token, expires: Date.now() + expiresIn * 1000, login }
  const text = JSON.stringify(account)
  writeFileSync(accountFile(), safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(text) : text, { mode: 0o600 })
}

function requestLogin(token) {
  return sessionFetch('https://login.yandex.ru/info?format=json', {
    credentials: 'omit',
    headers: { Authorization: `OAuth ${token}` }
  })
}

async function getLogin(token) {
  try {
    return (await (await requestLogin(token)).json()).login ?? ''
  } catch {
    // Signed in all the same: the name is only for the page
    return ''
  }
}

export function signOutOfYandex() {
  account = null
  rmSync(accountFile(), { force: true })
}

/**
 * @param {string} videoId
 * @param {number} duration
 * @param {boolean} isLive live voices, not a live stream
 */
export async function translateVideo(videoId, duration, isLive) {
  const translation = await askYandex({ videoId, duration, isLive })
  if (translation.url) { orders.remove(videoId) }
  return translation
}

/** The app puts its notifications here */
export const translationEvents = { onWait: () => {}, onEnd: () => {} }

const orders = createOrders(askYandex, {
  onWait: (...details) => translationEvents.onWait(...details),
  onEnd: (...details) => translationEvents.onEnd(...details)
})

/** Waits until Yandex has the translation, also when the video is closed */
export const orderTranslation = orders.add
export const getTranslationOrder = orders.getMode

function askYandex(video) {
  return translate(sessionFetch, { ...video, token: getAccount()?.token })
}
