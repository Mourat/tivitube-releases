/**
 * A made-up TV for the remote (Cast.kt), linked by any code that starts with 1234. It plays every video for two minutes.
 * GET /api/lounge/test?video=<id> chooses another video on the TV, /api/lounge/test?gone=1 switches the TV off.
 */
const PATH = '/api/lounge/'
const SCREEN = { screenId: 'offline-screen', name: 'Offline TV', loungeToken: 'offline-token', expiration: Date.now() + 86_400_000 }
const DURATION = 120

let listener = null
let last = 0
let events = []
let tv = { videoId: '', state: 3, position: 0, since: 0 }

const chunk = (list) => {
  const text = `${JSON.stringify(list)}\n`
  return `${Buffer.byteLength(text)}\n${text}`
}
const now = () => tv.position + (tv.state === 1 ? (Date.now() - tv.since) / 1000 : 0)

function tell(name, data) {
  const event = [++last, data === undefined ? [name] : [name, data]]
  events.push(event)
  listener?.write(chunk([event]))
}

function change(values, name = 'onStateChange') {
  tv = { ...tv, position: now(), ...values, since: Date.now() }
  tell(name, { videoId: tv.videoId, state: String(tv.state), currentTime: String(tv.position), duration: String(tv.state === 3 ? 0 : DURATION) })
}

function start(videoId, position) {
  change({ videoId, position, state: 3 }, 'nowPlaying')
  setTimeout(() => { if (tv.videoId === videoId) { change({ state: 1 }) } }, 1000)
}

const COMMANDS = {
  setPlaylist: ({ videoId, currentTime }) => start(videoId, Number(currentTime)),
  play: () => change({ state: 1 }),
  pause: () => change({ state: 2 }),
  seekTo: ({ newTime }) => change({ position: Number(newTime) }),
  setVolume: ({ volume }) => tell('onVolumeChanged', { volume, muted: 'false' }),
  stopVideo: () => change({ state: 2 })
}

/** @returns {boolean} whether the address belongs to the lounge, and is answered */
export function lounge(url, body, response) {
  if (!url.pathname.startsWith(PATH)) { return false }

  const form = Object.fromEntries(new URLSearchParams(body))
  const json = (status, value) => response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(value))

  switch (url.pathname.slice(PATH.length)) {
    case 'pairing/get_screen':
      if (form.pairing_code.startsWith('1234')) { json(200, { screen: SCREEN }) } else { json(404, {}) }
      break
    case 'pairing/get_lounge_token_batch':
      json(200, { screens: [SCREEN] })
      break
    case 'test':
      if (url.searchParams.has('gone')) { tell('loungeScreenDisconnected', {}) } else { start(url.searchParams.get('video'), 0) }
      json(200, {})
      break
    case 'bc/bind':
      if (url.searchParams.get('RID') === 'rpc') {
        listener = response
        response.on('close', () => { if (listener === response) { listener = null } })
        response.writeHead(200)
        response.flushHeaders()
        const missed = events.filter(([id]) => id > Number(url.searchParams.get('AID')))
        if (missed.length > 0) { response.write(chunk(missed)) }
      } else if (url.searchParams.has('SID')) {
        console.log('TV', form.req0__sc ?? url.searchParams.get('TYPE'), JSON.stringify(form))
        response.writeHead(200).end(chunk([1, last, 0]))
        COMMANDS[form.req0__sc]?.(Object.fromEntries(Object.entries(form).map(([key, value]) => [key.replace('req0_', ''), value])))
      } else {
        last = 0
        events = []
        tv = { videoId: '', state: 3, position: 0, since: 0 }
        const devices = JSON.stringify([{ type: 'LOUNGE_SCREEN', name: SCREEN.name, app: 'offline' }])
        response.writeHead(200).end(chunk([[0, ['c', 'offline-sid', '', 8]], [++last, ['S', 'offline-session']], [++last, ['loungeStatus', { devices }]]]))
        tell('onVolumeChanged', { volume: '40', muted: 'false' })
      }
      break
    default:
      json(404, {})
  }
  return true
}
