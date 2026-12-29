/**
 * WebView has no media controls of its own, so this stands in for `navigator.mediaSession`:
 * the player uses it as in a browser, and Android shows the video on the lock screen and in the notifications.
 */

import { listen, send } from './bridge'

/** @type {Map<string, (details: object) => void>} */
const actions = new Map()
let metadata = null
let playbackState = 'none'
let position = {}
let scheduled = false
let last = ''
/** While a TV plays: its volume @type {{ volume: number } | null} */
let remote = null
/** The setting: a playing video goes into a small window when the app is left */
let hasSmallWindow = true

/** @param {boolean} value */
export function setSmallWindow(value) {
  hasSmallWindow = value
  update()
}

/** @param {{ volume: number, relay: boolean } | null} value */
export function setRemote(value) {
  remote = value
  update()
}

/** A song has no page with a player @type {{ state: object, handlers: Record<string, (details: object) => void> } | null} */
let music = null

/**
 * @param {{ playing: boolean, title: string, artist: string, picture: string, position: number, duration?: number } | null} state
 * @param {Record<string, (details: object) => void>} handlers
 */
export function setMusic(state, handlers) {
  music = state && { state: { ...state, actions: Object.keys(handlers), speed: 1, sound: true }, handlers }
  update()
}

function update() {
  if (scheduled) { return }
  scheduled = true
  queueMicrotask(() => {
    scheduled = false
    const video = document.querySelector('video.player')
    const isOpen = (video !== null || remote !== null) && playbackState !== 'none'
    const state = music?.state ?? (isOpen
      ? {
          playing: playbackState === 'playing',
          title: metadata?.title ?? '',
          artist: metadata?.artist ?? '',
          picture: metadata?.artwork?.[0]?.src ?? '',
          actions: [...actions.keys()],
          position: position.position ?? video?.currentTime ?? 0,
          duration: Number.isFinite(position.duration) ? position.duration : undefined,
          speed: remote ? 1 : video.playbackRate,
          smallWindow: hasSmallWindow,
          ...remote ?? { width: video.videoWidth, height: video.videoHeight }
        }
      : null)

    // The position comes several times a second, Android counts it itself
    const { position: _, ...rest } = state ?? {}
    const text = JSON.stringify(state && rest)
    const expected = lastPosition.value + (state?.playing ? (performance.now() - lastPosition.time) / 1000 * state.speed : 0)
    if (text === last && (!state || Math.abs(state.position - expected) < 1.5)) { return }

    last = text
    lastPosition = { value: state?.position ?? 0, time: performance.now() }
    send('playback', state ? { state } : {})
  })
}

let lastPosition = { value: 0, time: 0 }

const mediaSession = {
  get metadata() { return metadata },
  set metadata(value) { metadata = value; update() },
  get playbackState() { return playbackState },
  set playbackState(value) { playbackState = value; update() },
  setActionHandler(action, handler) {
    if (handler) { actions.set(action, handler) } else { actions.delete(action) }
    update()
  },
  setPositionState(value = {}) { position = value; update() }
}

window.MediaMetadata ??= class { constructor(data) { Object.assign(this, data) } }
Object.defineProperty(navigator, 'mediaSession', { value: mediaSession, configurable: true })

listen('media', ({ action, seconds }) => {
  if (music) {
    music.handlers[action]?.({ action, seekTime: seconds })
    return
  }
  actions.get(action)?.({ action, seekTime: seconds })
  if (action === 'seekto') { position = { ...position, position: seconds } }
})
