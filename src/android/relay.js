/**
 * A TV with nothing but Google Cast cannot load a video of YouTube: only this app gets the pieces. So the TV asks the phone (Relay.kt),
 * and the questions are answered here.
 */

import { getLocalVideoInfo } from '../renderer/helpers/api/local'
import { getSabrData, getSabrFormats, hasSabr } from '../renderer/helpers/player/sabr-start'
import { buildFormatId, createMediaSegmentIndex } from '../renderer/helpers/player/SabrManifestParser'
import { createSabrSession, requestForTv } from '../renderer/helpers/player/SabrSchemePlugin'
import { qualityOf } from '../renderer/helpers/player/shown-quality'
import { ask, listen, send, toBase64 } from './bridge'
import { chooseForTv, dashList } from './tv-list'

/** Pieces of a track that are kept: a TV asks again when its connection breaks */
const KEPT = 4
/** Each time is a new request for the video, and YouTube blocks an address that sends many */
const NEW_SESSIONS = 3

/** @typedef {{ info: object, poToken?: string, clientInfo?: object }} Source as `getLocalVideoInfo()` gives it */

/** The one that the page of a video has loaded anyway @type {{ id: string, source: Source } | null} */
let offered = null
/** The one on the TV */
let video = null
/** Until the first pieces are there @type {{ id: string, video: Promise<object> } | null} */
let opening = null
/** The video that has the Russian voice. The voice itself is in TvVoice.kt */
let voiceOf = ''
let is4k = false
let count = 0

/**
 * @param {string} id
 * @param {Source} source
 */
export function offerVideo(id, source) { offered = { id, source } }

/** @param {string} id @returns {Source | null} */
export const getOffered = (id) => offered?.id === id ? offered.source : null

/** For a download, so that it needs no request of its own. Invidious tells the page less than a download needs @param {string} id */
export function takeOffered(id) {
  const source = getOffered(id)
  return source && hasSabr(source.info) ? source : null
}

/**
 * @param {string} id
 * @returns {Promise<{ path: string, duration: number, title?: string, artist?: string, quality: number }>} what the TV has to load. Takes as long as YouTube lets the start wait
 */
export async function openForTv(id) {
  if (video?.id !== id) {
    // Asked again while it loads: one session with YouTube is enough
    if (opening?.id !== id) { opening = { id, video: open(id) } }
    const mine = opening
    try {
      const opened = await mine.video
      if (opening === mine) { video = opened }
    } finally {
      if (opening === mine) { opening = null }
    }
  }
  if (video?.id !== id) { throw new Error('Another video was chosen') }

  const [sound, picture] = video.sources
  // The voice changes the sound, and the TV has to load it anew
  video.folder = String(++count)
  video.tracks = [voiceOf === id ? { ...sound, original: sound, kept: new Map() } : sound, picture]
  video.list = dashList(video.folder, video.duration, video.tracks.map(({ format, pieces }) => ({
    format, times: [...pieces.map(piece => piece.startTime), pieces.at(-1).endTime]
  })))
  return { path: `${video.folder}.mpd`, duration: video.duration, title: video.title, artist: video.author, quality: qualityOf(picture.format.width, picture.format.height) }
}

/** The TV could not play it: the next try begins with a new session */
export function forgetVideo() { video = opening = null }

/** Whether the TV may get more than 1080p @param {boolean} value */
export function allow4k(value) {
  if (is4k !== value) { forgetVideo() }
  is4k = value
}

/** Whether the TV got everything that it asked for. So it did not play for a reason of its own */
export const gotEverything = () => !!video && !video.isBroken

/**
 * The next `openForTv()` has this voice over the quiet original
 * @param {string} id of the video
 * @param {string | null} url of the voice
 * @param {{ original: number, spoken: number }} volumes 0 to 1
 * @returns {Promise<boolean>} whether the sound is another one now
 */
export async function setVoice(id, url, volumes) {
  if (url === null) {
    const had = voiceOf === id
    voiceOf = ''
    return had
  }
  // The voice of a saved video is only in the page
  const place = url.startsWith('blob:') ? { data: await toBase64([await (await fetch(url)).arrayBuffer()]) } : { url }
  await ask('castVoice', { ...place, ...volumes })
  voiceOf = id
  return true
}

/** The next cast begins with the original, until the page gives the voice again */
export function forgetVoice() { voiceOf = '' }

async function open(id) {
  const source = offered?.id === id ? offered.source : await getLocalVideoInfo(id)
  const { duration, formats } = getSabrFormats(source.info)
  const chosen = source.info.basic_info?.is_live ? null : chooseForTv(formats, is4k)
  if (!chosen) { throw new Error('Nothing that every TV plays') }

  const { title, author } = source.info.basic_info ?? {}
  const opened = { id, title, author, duration, mixing: Promise.resolve(), ids: chosen.map(buildFormatId), request: getRequest(source, chosen.map(buildFormatId)), left: NEW_SESSIONS }
  opened.sources = await Promise.all(chosen.map(async (format, i) => ({
    ...await readTrack(format, opened.ids[i], i === 0 ? 'audio' : 'video', duration, (...place) => load(opened, ...place)), kept: new Map()
  })))
  return opened
}

/**
 * What a player needs first, and where the pieces are
 * @param {object} format
 * @param {string} id of the format
 * @param {'audio' | 'video'} type
 * @param {number} duration in seconds
 * @param {ReturnType<typeof getRequest>} request
 */
export async function readTrack(format, id, type, duration, request) {
  const stream = { type, originalId: id, mimeType: format.mimeType.split(';', 1)[0] }
  let init
  const engine = {
    request: (_type, { uris: [uri] }) => ({
      promise: request(uri, 0, format.indexRange.end).then((data) => {
        init = data.slice(Number(format.initRange.start), Number(format.initRange.end) + 1)
        return { data }
      })
    })
  }
  const index = await createMediaSegmentIndex(format, stream, { getDuration: () => duration }, engine)
  return { type: stream.mimeType, format, pieces: Array.from({ length: index.getNumReferences() }, (_, n) => index.get(n)), init }
}

/**
 * Single pieces, outside of any player
 * @param {Source} source
 * @param {[string, string]} ids of the formats, sound and picture
 * @returns {(uri: string, start: number, end: number) => Promise<ArrayBuffer | Uint8Array>}
 */
export function getRequest({ info, poToken, clientInfo }, ids) {
  if (hasSabr(info)) {
    const session = createSabrSession(getSabrData(info, poToken, clientInfo))
    return async (uri) => (await requestForTv(session, uri, ids)).data
  }
  // The formats of Invidious have addresses of their own
  const addresses = new Map(info.streaming_data.adaptive_formats.map(format => [String(format.itag), format.url]))
  return async (uri, start, end) => {
    const address = addresses.get(new URL(uri).searchParams.get('formatId').split('-', 1)[0])
    const response = await fetch(address, { headers: { Range: `bytes=${start}-${end}` } })
    if (!response.ok) { throw new Error(`Answer ${response.status}`) }
    return response.arrayBuffer()
  }
}

/** The second try has a new session: YouTube ends one sometimes */
async function load(video, uri, start, end) {
  const { request } = video
  try {
    return await request(uri, start, end)
  } catch (error) {
    console.warn('A piece for the TV did not load', error)
    if (video.request === request) { await (video.renewing ??= renew(video)) }
    return video.request(uri, start, end)
  }
}

async function renew(video) {
  try {
    if (video.left-- === 0) { throw new Error('YouTube does not give this video to the TV') }
    video.request = getRequest(await getLocalVideoInfo(video.id), video.ids)
  } finally {
    video.renewing = null
  }
}

/** One after another in the order of the TV, because the voice goes on from piece to piece @returns {Promise<string>} in Base64 */
function addVoice(video, { original, init }, number) {
  const { startTime, endTime } = original.pieces[number]
  const sound = getPiece(video, original, number)
  const mixed = video.mixing.then(async () => ask('castMix', {
    data: await toBase64([init, await sound]), from: startTime, to: endTime, last: number === original.pieces.length - 1
  }))
  video.mixing = mixed.catch(() => {})
  return mixed
}

/** @returns {Promise<ArrayBuffer | Uint8Array | string>} */
function getPiece(video, track, number) {
  const { kept, pieces } = track
  if (!kept.has(number)) {
    const { startByte, endByte } = pieces[number]
    const piece = track.original ? addVoice(video, track, number) : load(video, pieces[number].getUris()[0], startByte, endByte)
    kept.set(number, piece)
    piece.catch(() => kept.delete(number))
    if (kept.size > KEPT) { kept.delete(kept.keys().next().value) }
  }
  return kept.get(number)
}

/** @param {string} path as `dashList()` names it */
async function answer(path) {
  const current = video
  const [folder, trackNumber, number] = path.split('/')
  if (!current || current.folder !== folder.replace('.mpd', '')) { return null }
  if (folder.endsWith('.mpd')) { return { type: 'application/dash+xml', body: await toBase64([current.list]) } }

  const track = current.tracks[trackNumber]
  if (number === 'init' && track) { return { type: track.type, body: await toBase64([track.init]) } }
  if (!track?.pieces[number]) { return null }

  const data = await getPiece(current, track, Number(number))
  // The next one is ready when the TV asks for it
  if (Number(number) + 1 < track.pieces.length) { getPiece(current, track, Number(number) + 1).catch(() => {}) }
  return { type: track.type, body: typeof data === 'string' ? data : await toBase64([data]) }
}

listen('piece', async ({ id, path }) => {
  try {
    const result = await answer(path)
    send('piece', { answer: id, ...result ?? { status: 404 } })
  } catch (error) {
    console.error('The TV gets no piece', path, error)
    if (video) { video.isBroken = true }
    send('piece', { answer: id, status: 503 })
  }
})
