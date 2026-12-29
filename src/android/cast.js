/**
 * The phone is the remote of a TV. One with a YouTube app plays the video from YouTube itself (Cast.kt). One with nothing but
 * Google Cast takes it from the phone (GoogleCast.kt, relay.js).
 */

import { computed, reactive, ref } from 'vue'

import i18n from '../renderer/i18n/index'
import { showToast } from '../renderer/helpers/utils'
import { ask, listen, send } from './bridge'
import { openForTv } from './relay'

export const cast = reactive({
  /** Name of the TV that is connected @type {string | null} */
  tv: null,
  /** Whether the video goes through the phone */
  relay: false,
  video: '',
  playing: false,
  loading: false,
  position: 0,
  duration: 0,
  /** 0 to 100, -1 until the TV has told it */
  volume: -1
})

const lists = ref({ tvs: [], castTvs: [] })
/** `isGoogle`: found by Google Cast @type {import('vue').ComputedRef<{ id: string, name: string, isGoogle: boolean }[]>} */
export const tvs = computed(() => [...lists.value.tvs, ...lists.value.castTvs.map(tv => ({ ...tv, isGoogle: true }))])
export const isCastOpen = ref(false)
/** The video that the TV was asked for. What it played before is still on its way */
let wanted = ''
let heard = { position: 0, time: 0 }
/** The player of Google Cast forgets a video that has ended or failed */
let isOver = false
/** @type {(() => void) | null} */
let onEnded = null

/** @param {(() => void) | null} listener the video through the phone is over. A YouTube app goes on to the next one by itself */
export function setEndedListener(listener) { onEnded = listener }

function hear(state) {
  Object.assign(cast, state)
  heard = { position: cast.position, time: performance.now() }
}

listen('tvs', (list) => { lists.value.tvs = list })
listen('castTvs', (list) => { lists.value.castTvs = list })
listen('cast', (answer) => {
  const { event, ...state } = answer ?? {}
  if (cast.tv === null) {
    // While it connects, the TV tells its volume
    if (answer !== null) { cast.volume = state.volume }
    return
  }
  if (answer === null) {
    showToast(i18n.global.t('App.TV gone'))
    cast.tv = null
  } else if (!wanted || state.video === wanted) {
    wanted = ''
    hear(state)
    if (event) { isOver = true }
    if (event === 'failed') { showToast(i18n.global.t('App.TV cannot play')) }
    if (event === 'ended') { onEnded?.() }
  }
})

// The TV tells its position only when something changes
setInterval(() => {
  if (cast.tv === null || !cast.playing) { return }
  const position = heard.position + (performance.now() - heard.time) / 1000
  cast.position = cast.duration > 0 ? Math.min(position, cast.duration) : position
}, 500)

/** @param {string} id one of `tvs` */
export async function connectTv(id) {
  cast.volume = -1
  const { name, relay } = await ask('castConnect', { tv: id })
  hear({ tv: name, relay, video: '', playing: false, loading: true, position: 0, duration: 0 })
}

/** The position stays: the phone goes on from there */
export function disconnectTv() {
  cast.tv = null
  send('castStop')
}

/**
 * @param {string} video
 * @param {number} position
 */
export function playOnTv(video, position) {
  wanted = video
  isOver = false
  hear({ video, playing: false, loading: true, position, duration: 0 })
  if (cast.relay) { playThroughPhone(video, position) } else { send('castPlay', { video, position }) }
}

async function playThroughPhone(video, position) {
  // The one before, while the new one is on its way
  command('pause')
  try {
    const media = await openForTv(video)
    if (cast.tv === null || cast.video !== video) { return }
    send('castLoad', { video, position, picture: `https://i.ytimg.com/vi/${video}/hqdefault.jpg`, ...media })
  } catch (error) {
    console.error('The TV gets no video', error)
    if (cast.tv === null || cast.video !== video) { return }
    isOver = true
    hear({ loading: false })
    showToast(i18n.global.t('App.TV cannot play'))
  }
}

const command = (command, values = {}) => send('castCommand', { command, values })

export function togglePlayOnTv() {
  if (isOver) {
    playOnTv(cast.video, cast.duration > 0 && cast.position >= cast.duration - 1 ? 0 : cast.position)
    return
  }
  command(cast.playing ? 'pause' : 'play')
  hear({ playing: !cast.playing })
}

/** @param {number} position */
export function seekOnTv(position) {
  if (isOver) {
    playOnTv(cast.video, position)
    return
  }
  command('seekTo', { newTime: String(Math.round(position)) })
  hear({ position })
}

/** @param {number} volume */
export function setTvVolume(volume) {
  command('setVolume', { volume: String(volume) })
  cast.volume = volume
}
