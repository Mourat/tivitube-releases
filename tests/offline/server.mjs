import { createServer } from 'node:https'
import { setTimeout } from 'node:timers/promises'

import { answer } from './answers.mjs'
import { lounge } from './lounge.mjs'

/**
 * Stands in for every address the app asks
 * @param {{key: Buffer, cert: Buffer}} certificate
 */
export function offlineServer(certificate) {
  return createServer(certificate, async (request, response) => {
    const url = new URL(request.url, `https://${request.headers.host}`)
    const chunks = await Array.fromAsync(request)
    if (url.host === 'offline.googlevideo.com' && request.method === 'POST') {
      response.writeHead(200, { 'Access-Control-Allow-Origin': request.headers.origin ?? '*', 'Content-Type': 'application/vnd.yt-ump' })
      return (await import('./sabr.mjs')).stream(url, Buffer.concat(chunks), response)
    }
    if (lounge(url, Buffer.concat(chunks).toString(), response)) { return }
    const { status = 200, headers, body } = request.method === 'OPTIONS'
      ? { status: 204 }
      : answer(url, Buffer.concat(chunks).toString(), request.headers.range)

    console.log(status, request.method, url.host + url.pathname)
    if (process.env.OFFLINE_SLOW && url.href.includes(process.env.OFFLINE_SLOW)) { await setTimeout(15_000) }
    response.writeHead(status, {
      'Access-Control-Allow-Origin': request.headers.origin ?? '*',
      'Access-Control-Allow-Headers': request.headers['access-control-request-headers'] ?? '*',
      'Access-Control-Allow-Credentials': 'true',
      ...headers
    })
    response.end(body)
  })
}
