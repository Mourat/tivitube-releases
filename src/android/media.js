/**
 * WebView has no media controls of its own, so this stands in for `navigator.mediaSession`:
 * the player uses it as in a browser, and Android passes the keys of the remote to it.
 */

import { listen, send } from './bridge'

/** @type {Map<string, (details: object) => void>} */
const actions = new Map()
let metadata = null
let playbackState = 'none'
let position = {}
let scheduled = false
let last = ''
/** A song has no page with a player @type {{ state: object, handlers: Record<string, (details: object) => void> } | null} */
let music = null

/**
 * @param {{ playing: boolean, title: string, artist: string, picture: string, position: number, duration?: number } | null} state
 * @param {Record<string, (details: object) => void>} handlers
 */
export function setMusic(state, handlers) {
  music = state && { state: { ...state, actions: Object.keys(handlers), speed: 1 }, handlers }
  update()
}

function update() {
  if (scheduled) { return }
  scheduled = true
  queueMicrotask(() => {
    scheduled = false
    const video = document.querySelector('video.player')
    const isOpen = video !== null && playbackState !== 'none'
    const state = music?.state ?? (isOpen
      ? {
          playing: playbackState === 'playing',
          title: metadata?.title ?? '',
          artist: metadata?.artist ?? '',
          picture: metadata?.artwork?.[0]?.src ?? '',
          actions: [...actions.keys()],
          position: position.position ?? video.currentTime,
          duration: Number.isFinite(position.duration) ? position.duration : undefined,
          speed: video.playbackRate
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
