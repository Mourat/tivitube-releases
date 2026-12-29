/** The few parts of Electron that src/main/account.js and src/main/yandex.js use */

import { ask, send } from './bridge'

export const app = {
  getPath: () => '',
  getLocaleCountryCode: () => new Intl.Locale(navigator.language).region ?? ''
}

/** Android keeps the files of an app away from the others, and encrypts the storage */
export const safeStorage = { isEncryptionAvailable: () => false }

export const shell = { openExternal: async (url) => send('open', { url }) }

export const session = { defaultSession: { fetch: nativeFetch } }

/**
 * A request without the limits of a page: any header, any address
 * @param {string} url
 * @param {RequestInit} [options]
 */
async function nativeFetch(url, options = {}) {
  // Turns every kind of body into bytes and knows its type
  const request = new Request('https://body.invalid', { method: 'POST', body: options.body ?? '' })
  const type = options.body === undefined ? null : request.headers.get('Content-Type')
  const body = options.body === undefined ? undefined : toBase64(new Uint8Array(await request.arrayBuffer()))

  const answer = await ask('fetch', {
    method: options.method ?? 'GET',
    url,
    headers: { 'User-Agent': navigator.userAgent, ...type && { 'Content-Type': type }, ...options.headers },
    body
  })
  const isEmpty = [204, 205, 304].includes(answer.status)
  return new Response(isEmpty ? null : fromBase64(answer.body), { status: answer.status, headers: { 'Content-Type': answer.type } })
}

// Uint8Array has these itself only from WebView 140, and Android 8 and 9 get no WebView after 138

/** @param {Uint8Array} bytes */
function toBase64(bytes) {
  return btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''))
}

/** @param {string} text */
function fromBase64(text) {
  return Uint8Array.from(atob(text), character => character.charCodeAt(0))
}
