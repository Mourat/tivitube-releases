import { readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:https'
import { setTimeout } from 'node:timers/promises'

import { answer } from './answers.mjs'
import { lounge } from './lounge.mjs'
import { inLanguageOfRequest } from './russian.mjs'

/** @param {URL} url @returns {boolean} whether this piece is one of those that OFFLINE_FORBIDDEN still refuses */
function isForbidden({ host, pathname, searchParams }) {
  const file = process.env.OFFLINE_FORBIDDEN
  if (!file || !(host === 'offline.googlevideo.com' || (host === 'media.test' && !pathname.startsWith('/sound')))) { return false }
  const text = readFileSync(file, 'utf8').trim()
  if (text === 'session') { return !searchParams.has('locked') }
  if (text === 'account') { return searchParams.has('locked') }
  const left = Number(text)
  if (left > 0) { writeFileSync(file, String(left - 1)) }
  return left > 0
}

/**
 * Stands in for every address the app asks
 * @param {{key: Buffer, cert: Buffer}} certificate
 */
export function offlineServer(certificate) {
  return createServer(certificate, async (request, response) => {
    const url = new URL(request.url, `https://${request.headers.host}`)
    const chunks = await Array.fromAsync(request)
    if (request.method !== 'OPTIONS' && isForbidden(url)) {
      console.log(403, url.host + url.pathname)
      response.writeHead(403, { 'Access-Control-Allow-Origin': request.headers.origin ?? '*' })
      return response.end()
    }
    if (url.host === 'offline.googlevideo.com' && request.method === 'POST') {
      response.writeHead(200, { 'Access-Control-Allow-Origin': request.headers.origin ?? '*', 'Content-Type': 'application/vnd.yt-ump' })
      return (await import('./sabr.mjs')).stream(url, Buffer.concat(chunks), response)
    }
    if (lounge(url, Buffer.concat(chunks).toString(), response)) { return }
    const { status = 200, headers, body } = request.method === 'OPTIONS'
      ? { status: 204 }
      : answer(url, Buffer.concat(chunks).toString(), request.headers.range)

    console.log(status, request.method, url.host + url.pathname, request.headers.authorization ? 'account' : '')
    if (process.env.OFFLINE_SLOW && url.href.includes(process.env.OFFLINE_SLOW)) { await setTimeout(15_000) }
    response.writeHead(status, {
      'Access-Control-Allow-Origin': request.headers.origin ?? '*',
      'Access-Control-Allow-Headers': request.headers['access-control-request-headers'] ?? '*',
      'Access-Control-Allow-Credentials': 'true',
      ...headers
    })
    response.end(typeof body === 'string' && url.host === 'www.youtube.com'
      ? inLanguageOfRequest(body, Buffer.concat(chunks).toString(), request.headers['accept-language'])
      : body)
  })
}
