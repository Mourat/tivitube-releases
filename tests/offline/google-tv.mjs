/**
 * A made-up TV with Google Cast (GoogleCast.kt) for a debug build in the emulator, where it is always in the list as "Test TV".
 * It loads the whole video from the phone, checks with ffmpeg that every picture and sound can be decoded, and then only counts the time.
 *
 *   node tests/offline/google-tv.mjs <serial of the emulator>
 *
 * Enter "gone" switches the TV off, "home" closes the player with the remote of the TV,
 * "hd" makes it a TV without 4K,
 * "back" leaves it as a Shield does: it says that it loads, and asks for nothing. Needs `adb` and `ffmpeg`, and the certificate of android.mjs.
 */
import { execFile, execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { createServer } from 'node:tls'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

/** What the TV got to hear, for a look at the voice-over */
const SOUND = '/tmp/fontube-tv.wav'
const SPACE = 'urn:x-cast:com.google.cast.'
const PORT = 18009
const folder = fileURLToPath(new URL('../../.tmp/offline/', import.meta.url))
const adb = (...parameters) => execFileSync('adb', ['-s', process.argv[2], ...parameters])

function encode({ from, to, namespace, data }) {
  const varint = (value) => value > 127 ? [value & 127 | 128, ...varint(value >>> 7)] : [value]
  const text = (field, value) => [Buffer.from([field << 3 | 2, ...varint(Buffer.byteLength(value))]), Buffer.from(value)]
  const body = Buffer.concat([Buffer.from([8, 0]), ...text(2, from), ...text(3, to), ...text(4, namespace), Buffer.from([40, 0]), ...text(6, JSON.stringify(data))])
  const size = Buffer.alloc(4)
  size.writeUInt32BE(body.length)
  return Buffer.concat([size, body])
}

function decode(bytes) {
  const texts = {}
  let at = 0
  const number = () => {
    let value = 0
    for (let shift = 0; ; shift += 7) {
      value |= (bytes[at] & 127) << shift
      if (bytes[at++] < 128) { return value }
    }
  }
  while (at < bytes.length) {
    const tag = number()
    const value = number()
    if ((tag & 7) === 2) { texts[tag >> 3] = bytes.toString('utf8', at, at += value) }
  }
  return { from: texts[2], to: texts[3], namespace: texts[4], data: JSON.parse(texts[6]) }
}

let connection = null
let isOpen = false
let volume = 0.3
let lastMedia = 0
/** "hd": refuses VP9 */
let mode = ''
/** @type {null | { id: number, media: object, state: string, position: number, since: number, idleReason?: string }} */
let playing = null

const send = (from, namespace, data) => connection?.write(encode({ from, to: 'sender-0', namespace: SPACE + namespace, data }))
const now = () => Math.min(playing.position + (playing.state === 'PLAYING' ? (Date.now() - playing.since) / 1000 : 0), playing.media.duration)
const tellDevice = (requestId = 0) => send('receiver-0', 'receiver', { type: 'RECEIVER_STATUS', requestId, status: {
  volume: { level: volume, muted: false }, ...isOpen ? { applications: [{ appId: 'CC1AD845', sessionId: 'player', transportId: 'player-1' }] } : {}
} })

function change(values, requestId = 0) {
  Object.assign(playing, { position: now(), since: Date.now() }, values)
  const { id, media, state, position, idleReason } = playing
  send('player-1', 'media', { type: 'MEDIA_STATUS', requestId, status: [{ mediaSessionId: id, playerState: state, currentTime: position, idleReason, media }] })
}

/** The way from this computer to the phone */
function forward(address) {
  const url = new URL(address)
  adb('forward', `tcp:${PORT}`, `tcp:${url.port}`)
  url.host = `127.0.0.1:${PORT}`
  return url
}

async function load({ media, currentTime, requestId }) {
  if (mode === 'hd') {
    const list = await (await fetch(forward(media.contentId))).text()
    if (list.includes('webm')) {
      send('player-1', 'media', { type: 'LOAD_FAILED', requestId })
      return
    }
  }
  playing = { id: ++lastMedia, media, state: 'BUFFERING', position: currentTime, since: Date.now() }
  const mine = playing
  change({}, requestId)
  const url = forward(media.contentId)
  const started = Date.now()
  const { stderr } = await promisify(execFile)('ffmpeg', ['-hide_banner', '-nostats', '-i', url.href, '-map', '0', '-stats', '-f', 'null', '-', '-map', '0:a', '-y', SOUND], { timeout: 120_000 }).catch(error => ({ stderr: String(error) }))
  console.log('TV decoded', Date.now() - started, 'ms', stderr.split('\n').filter(line => /Stream #0|error|invalid|frame=/i.test(line)).map(line => line.trim().split('\r').at(-1)).join('\n   '))
  const strange = await fetch(url.origin + '/other/1.mpd').then(({ status }) => status)
  console.log('TV asks without the key:', strange)
  if (playing === mine) { change({ state: 'PLAYING' }) }
}

setInterval(() => {
  if (playing?.state === 'PLAYING' && now() >= playing.media.duration) { change({ state: 'IDLE', idleReason: 'FINISHED' }) }
}, 200)

const ANSWERS = {
  PING: () => send('receiver-0', 'tp.heartbeat', { type: 'PONG' }),
  CONNECT: () => {},
  LAUNCH: ({ requestId }) => { isOpen = true; setTimeout(tellDevice, 500, requestId) },
  STOP: ({ requestId }) => { isOpen = false; playing = null; tellDevice(requestId) },
  SET_VOLUME: ({ volume: { level }, requestId }) => { volume = level; tellDevice(requestId) },
  LOAD: load,
  PLAY: ({ requestId }) => change({ state: 'PLAYING' }, requestId),
  PAUSE: ({ requestId }) => change({ state: 'PAUSED' }, requestId),
  SEEK: ({ currentTime, requestId }) => change({ position: currentTime }, requestId)
}

createServer({ key: readFileSync(`${folder}key.pem`), cert: readFileSync(`${folder}cert.pem`) }, (socket) => {
  connection = socket
  let rest = Buffer.alloc(0)
  socket.on('error', () => {})
  socket.on('close', () => { console.log('TV: the phone is gone'); isOpen = false; playing = null })
  socket.on('data', (data) => {
    rest = Buffer.concat([rest, data])
    while (rest.length >= 4 && rest.length >= 4 + rest.readUInt32BE(0)) {
      const { data: message, to } = decode(rest.subarray(4, 4 + rest.readUInt32BE(0)))
      rest = rest.subarray(4 + rest.readUInt32BE(0))
      if (message.type !== 'PING') { console.log('TV hears', to, JSON.stringify(message)) }
      ANSWERS[message.type]?.(message)
    }
  })
}).listen(8009, () => console.log('TV is on'))

createInterface({ input: process.stdin }).on('line', (line) => {
  if (line === 'gone') { connection?.destroy() }
  if (line === 'back') { change({ state: 'BUFFERING' }) }
  if (line === 'hd') { mode = line }
  if (line === 'home') { isOpen = false; tellDevice() }
})
