/**
 * Voice-over of a YouTube video by Yandex: the service answers with a link to an MP3 as long as the video.
 * Unofficial protocol (protobuf over HTTPS), as in github.com/FOSWLY/vot.js (MIT). When it stops working,
 * compare KEY, VERSION and the fields of the messages with that library first.
 * This file has no Electron imports, so that the tests can use it.
 */

const YEAR_IN_SECONDS = 31_536_000
const HOST = 'https://api.browser.yandex.ru'
const SESSION_PATH = '/session/create'
const TRANSLATE_PATH = '/video-translation/translate'
const AUDIO_PATH = '/video-translation/audio'
/** The sound goes to Yandex in pieces of this size */
const AUDIO_PIECE = 5_295_308
const KEY = 'bt8xH3VOlb4mqf0nqAibnDOoiPlXsisf'
const VERSION = '26.12.1.2556'
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 YaBrowser/26.12.0.0 Safari/537.36'

const Status = {
  /** Also a new video whose sound did not come in time. The sound does not help any more, only time */
  FAILED: 0,
  FINISHED: 1,
  WAITING: 2,
  LONG_WAITING: 3,
  /** The link has the voice for the first minutes only, the rest comes later */
  PART: 5,
  /** A new video: Yandex starts only when it gets the sound */
  AUDIO_REQUESTED: 6,
  /** No live voices for this video without an account */
  ACCOUNT_REQUIRED: 7
}

/**
 * @typedef {object} Translation
 * @property {string | null} url the MP3
 * @property {boolean} isLater ask again in `remaining` seconds
 * @property {number} remaining
 * @property {string | undefined} language of the video as the service heard it
 * @property {boolean} isLive the voices sound like the people in the video, not like a reader
 * @property {boolean} needsAccount live voices were asked for, and Yandex wants an account for them
 * @property {boolean} isAccountRefused Yandex forbids this account, the answer is the one for people without an account
 * @property {boolean} canOrder the asked voice does not exist yet, and Yandex makes one when it gets the sound
 * @property {boolean} hasFailed Yandex could not translate the video
 */

/** @type {{uuid: string, secretKey: string, end: number} | null} */
let voiceSession = null
/** @type {Set<string>} translations that Yandex got the sound for */
const ordered = new Set()

/**
 * Without live voices, or until they are ready, the answer is the ordinary voice.
 * @param {typeof fetch} fetch
 * @param {{videoId: string, duration: number, isLive: boolean, from?: string, to: string, token?: string, audio?: Uint8Array}} video
 * `audio` is the sound of the video, it starts a translation that does not exist yet. `from` is empty when Yandex has to
 * find out the language itself
 * @returns {Promise<Translation>}
 */
export async function translate(fetch, { isLive, token, audio, ...video }) {
  if (!isLive) { return describe(await requestTranslation(fetch, video, false, { audio })) }

  const live = await requestTranslation(fetch, video, true, { token, audio })
  if (live.url) { return describe(live) }

  const plain = describe(await requestTranslation(fetch, video, false, { audio }))
  const later = describe(live)
  return {
    ...plain,
    ...later.isLater ? { isLater: true, remaining: later.remaining } : {},
    canOrder: plain.canOrder || later.canOrder,
    needsAccount: live.status === Status.ACCOUNT_REQUIRED,
    isAccountRefused: live.isAccountRefused
  }
}

/** @returns {Translation} */
function describe({ status, id, ...answer }) {
  const wantsAudio = status === Status.AUDIO_REQUESTED

  return {
    ...answer,
    isLater: [Status.PART, Status.WAITING, Status.LONG_WAITING].includes(status) || (wantsAudio && ordered.has(id)),
    canOrder: wantsAudio && !ordered.has(id),
    hasFailed: status === Status.FAILED,
    needsAccount: false
  }
}

async function requestTranslation(fetch, video, isLive, { token, audio }) {
  let isAccountRefused = false
  let refusal = ''
  const send = (headers) => postSigned(fetch, TRANSLATE_PATH, encodeRequest(video, isLive), headers)
  const request = async () => {
    let message
    if (token && !isAccountRefused) {
      try {
        message = await send({ Authorization: `OAuth ${token}` })
      } catch (error) {
        if (![401, 403].includes(error.status)) { throw error }
        // Ready live voices are there for everybody
        isAccountRefused = true
        refusal = `, with the account ${error.status}`
      }
    }
    try {
      message ??= await send({})
    } catch (error) {
      error.message += refusal
      throw error
    }
    return { ...decodeTranslation(message), isAccountRefused }
  }

  const answer = await request()
  if (!audio || answer.status !== Status.AUDIO_REQUESTED || ordered.has(answer.id)) { return answer }

  const fileId = `random-web_sabr-${crypto.randomUUID()}`
  const count = Math.ceil(audio.length / AUDIO_PIECE)
  for (let index = 0; index < count; index++) {
    const piece = audio.subarray(index * AUDIO_PIECE, (index + 1) * AUDIO_PIECE)
    await postSigned(fetch, AUDIO_PATH, encodeAudio(video.videoId, answer.id, fileId, piece, index, count), {}, {
      method: 'PUT',
      timeout: 120_000
    })
  }
  ordered.add(answer.id)

  return await request()
}

async function postSigned(fetch, path, body, headers, options) {
  if (!voiceSession || Date.now() >= voiceSession.end) { voiceSession = await createSession(fetch) }

  const pass = `${voiceSession.uuid}:${path}:${VERSION}`

  try {
    return await post(fetch, path, body, {
      'Vtrans-Signature': await sign(body),
      'Sec-Vtrans-Sk': voiceSession.secretKey,
      'Sec-Vtrans-Token': `${await sign(pass)}:${pass}`,
      ...headers
    }, options)
  } catch (error) {
    // The session may be the reason: the next try gets a new one
    voiceSession = null
    throw error
  }
}

async function createSession(fetch) {
  const uuid = crypto.randomUUID().replaceAll('-', '').toUpperCase()
  const body = Buffer.concat([text(1, uuid), text(2, 'video-translation')])
  const fields = decode(await post(fetch, SESSION_PATH, body, { 'Vtrans-Signature': await sign(body) }))
  if (!fields[1]) { throw new Error('No session key') }

  return { uuid, secretKey: fields[1].toString(), end: Date.now() + (fields[2] ?? 0) * 1000 }
}

const videoUrl = (videoId) => `https://youtu.be/${videoId}`

/** Only the last piece tells how many there are */
export function encodeAudio(videoId, translationId, fileId, piece, index, count) {
  const audio = Buffer.concat([...index > 0 ? [number(1, index)] : [], bytes(2, piece)])
  const part = Buffer.concat([bytes(1, audio), ...index === count - 1 ? [number(2, count)] : [], text(3, fileId), number(4, 1)])

  return Buffer.concat([text(1, translationId), text(2, videoUrl(videoId)), bytes(4, part)])
}

/** @param {{videoId: string, duration: number, from?: string, to: string}} video */
export function encodeRequest({ videoId, duration, from, to }, isLive) {
  const length = Buffer.alloc(8)
  length.writeDoubleLE(duration)

  return Buffer.concat([
    text(3, videoUrl(videoId)),
    number(5, 1),
    varint(6 << 3 | 1), length,
    number(7, 1),
    // 9: the person chose the language
    ...from ? [text(8, from), number(9, 1)] : [],
    text(14, to),
    number(15, 1),
    number(16, 2),
    ...isLive ? [number(18, 1)] : []
  ])
}

export function decodeTranslation(message) {
  const fields = decode(message)
  const url = fields[1]?.toString()

  return {
    status: fields[4] ?? 0,
    url: url?.startsWith('https://') ? url : null,
    remaining: fields[5] ?? 0,
    id: fields[7]?.toString() ?? '',
    language: fields[8]?.toString(),
    isLive: fields[10] === 1
  }
}

async function post(fetch, path, body, headers, { method = 'POST', timeout = 15_000 } = {}) {
  const response = await fetch(HOST + path, {
    method,
    credentials: 'omit',
    signal: AbortSignal.timeout(timeout),
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/x-protobuf',
      'Content-Type': 'application/x-protobuf',
      ...headers
    },
    body
  })
  if (!response.ok) {
    // Yandex sometimes tells why
    const reason = (await response.text().catch(() => '')).replaceAll(/<[^>]*>|[^ -~]+/g, ' ').trim().slice(0, 80)
    throw Object.assign(new Error(`${path} answered ${response.status} ${reason}`.trim()), { status: response.status })
  }

  return Buffer.from(await response.arrayBuffer())
}

/** @param {string | Buffer} data */
export async function sign(data) {
  const key = await crypto.subtle.importKey('raw', Buffer.from(KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return Buffer.from(await crypto.subtle.sign('HMAC', key, Buffer.from(data))).toString('hex')
}

// #region Protobuf: the few field types these messages use

function varint(value) {
  const bytes = []
  while (value > 0x7F) {
    bytes.push(value & 0x7F | 0x80)
    value >>>= 7
  }
  return Buffer.from([...bytes, value])
}

function number(field, value) {
  return Buffer.concat([varint(field << 3), varint(value)])
}

function bytes(field, value) {
  return Buffer.concat([varint(field << 3 | 2), varint(value.length), value])
}

function text(field, value) {
  return bytes(field, Buffer.from(value))
}

/** @returns {Record<number, number | Buffer>} doubles and floats are left out, no answer needs them */
function decode(message) {
  const fields = {}
  let position = 0

  function readVarint() {
    let value = 0
    for (let factor = 1; position < message.length; factor *= 128) {
      const byte = message[position++]
      value += (byte & 0x7F) * factor
      if (byte < 0x80) { return value }
    }
    throw new Error('Broken message')
  }

  while (position < message.length) {
    const tag = readVarint()
    const field = tag >>> 3

    switch (tag & 7) {
      case 0:
        fields[field] = readVarint()
        break
      case 1:
        position += 8
        break
      case 2: {
        const length = readVarint()
        if (position + length > message.length) { throw new Error('Broken message') }
        fields[field] = message.subarray(position, position + length)
        position += length
        break
      }
      case 5:
        position += 4
        break
      default:
        throw new Error('Broken message')
    }
  }

  return fields
}

// #endregion

/**
 * What the person copied from Yandex may be a token instead of a code: alone, or in the address of the page.
 * @param {string} text
 * @returns {{token: string, expiresIn: number} | null} null: it is a code, those have at most 16 characters
 */
export function parseToken(text) {
  const token = text.match(/access_token=([\w.-]+)/)?.[1] ?? text.match(/^[\w.-]{30,}$/)?.[0]

  return token ? { token, expiresIn: Number(text.match(/expires_in=(\d+)/)?.[1] ?? YEAR_IN_SECONDS) } : null
}
