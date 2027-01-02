/**
 * Plays the sound of one song after another. Only the sound is loaded, with the same requests as for a video (SABR).
 * The next song is prepared while the present one plays: YouTube lets the start of each one wait for about 5 seconds.
 */

import shaka from 'shaka-player'
import { computed, markRaw } from 'vue'

import { isRefused } from '../../renderer/helpers/api/kept-session'
import { getLocalVideoInfo } from '../../renderer/helpers/api/local'
import { getSabrData, getSabrFormats, hasAddresses, hasSabr } from '../../renderer/helpers/player/sabr-start'
import { buildFormatId, createMediaSegmentIndex, MANIFEST_TYPE_SABR } from '../../renderer/helpers/player/SabrManifestParser'
import { createSabrSession, requestEarly, setupSabrScheme } from '../../renderer/helpers/player/SabrSchemePlugin'
import { loudnessGain, setGain } from '../../renderer/helpers/player/sound'

/** YouTube's addresses live for six hours */
const KEPT_TIME = 3600_000

/** YouTube does not give this song. `isBlocked`: it gives nothing at all now, to this session or to this address */
export class SongError extends Error {
  constructor(message, isBlocked) {
    super(message)
    this.isBlocked = isBlocked
  }
}

/** @typedef {{ uri: string, type: string, sabrData?: object, loudness?: number, source?: import('../tracks').Source }} Sound */

/** @type {Map<string, { time: number, sound: Promise<Sound> }>} */
const prepared = new Map()

/** @param {string} id */
export function prepareSound(id) {
  const kept = prepared.get(id)
  if (kept && Date.now() - kept.time < KEPT_TIME) { return kept.sound }

  // The present song and the next one
  if (prepared.size > 1) { prepared.delete(prepared.keys().next().value) }
  const sound = loadSound(id)
  prepared.set(id, { time: Date.now(), sound })
  sound.catch(() => prepared.delete(id))
  return sound
}

/** What YouTube has said about a song that is ready to play @param {string} id */
export const getSource = async (id) => (await prepared.get(id)?.sound)?.source

/** @returns {Promise<Sound>} */
async function loadSound(id) {
  const { info, poToken, clientInfo, isFromAccount } = await getLocalVideoInfo(id, undefined, false)
  const { status, reason } = info.playability_status
  if (status === 'OK' && hasAddresses(info)) {
    const list = await info.toDash({ format_filter: format => format.has_video })
    return { uri: `data:application/dash+xml;charset=UTF-8,${encodeURIComponent(list)}`, type: 'application/dash+xml', source: { info, isFromAccount }, isFromAccount }
  }
  if (status !== 'OK' || !hasSabr(info)) { throw new SongError(reason ?? status, isRefused(info.playability_status)) }

  const { duration, formats } = getSabrFormats(info)
  const sounds = formats.filter(({ width, isDrc, isVoiceBoost }) => !width && !isDrc && !isVoiceBoost)
  const [audio] = [...sounds].sort((a, b) => Number(b.isOriginal === true) - Number(a.isOriginal === true) || b.bitrate - a.bitrate)
  // YouTube wants the name of a picture too, and sends none
  const [video] = formats.filter(({ width }) => width).sort((a, b) => a.bitrate - b.bitrate)
  if (!audio || !video) { throw new SongError('No sound') }

  const sabrData = getSabrData(info, poToken, clientInfo)
  await loadStart(sabrData, duration, audio, video)
  return {
    uri: `data:${MANIFEST_TYPE_SABR},${encodeURIComponent(JSON.stringify({ duration, formats: [audio, video], captions: [] }))}`,
    type: MANIFEST_TYPE_SABR,
    sabrData,
    source: { info, poToken, clientInfo },
    loudness: info.player_config?.audio_config?.loudness_db ?? info.streaming_data.adaptive_formats.find(format => format.itag === audio.itag)?.loudness_db
  }
}

/** The requests that the player sends first, as `loadSabrStart()` does for a video */
async function loadStart(sabrData, duration, audio, video) {
  const session = sabrData.session = markRaw(createSabrSession(sabrData))
  const ids = [audio, video].map(buildFormatId)
  const engine = { request: (_type, { uris: [uri] }) => ({ promise: requestEarly(session, uri, ids) }) }
  const stream = { type: 'audio', originalId: ids[0], mimeType: audio.mimeType.split(';', 1)[0] }
  const index = await createMediaSegmentIndex(audio, stream, { getDuration: () => duration }, engine, ids[1])
  await requestEarly(session, index.get(0).getUris()[0], ids)
}

const audio = document.createElement('audio')
/** @type {shaka.Player | null} */
let player = null
let stream = null
let run = 0
let isOpen = false
let fromAccount = false
const noSize = computed(() => 0)

/**
 * @param {{ onError: (error: Error) => void } & Record<string, () => void>} handlers the others are events of the audio element
 */
export function listenToSound({ onError, ...events }) {
  Object.entries(events).forEach(([name, handler]) => audio.addEventListener(name, handler))
  reportError = onError
}
let reportError = () => {}

async function getPlayer() {
  if (player) { return player }
  player = new shaka.Player()
  player.configure({
    streaming: { bufferingGoal: 60, rebufferingGoal: 0.5, bufferBehind: 60, retryParameters: { timeout: 60_000 } },
    manifest: { disableVideo: true }
  })
  player.addEventListener('error', ({ detail }) => {
    if (detail.severity === shaka.util.Error.Severity.CRITICAL) { reportError(detail) }
  })
  await player.attach(audio)
  return player
}

/**
 * @param {string} id
 * @param {number} [position] in seconds
 * @param {number} [wait] in milliseconds: the user may be on the way to a later song, and each one is a request to YouTube
 * @returns {Promise<boolean>} false: another song was chosen meanwhile
 */
export async function playSound(id, position = 0, wait = 0) {
  const current = ++run
  isOpen = false
  audio.pause()
  if (wait > 0 && !prepared.has(id)) {
    await new Promise(resolve => setTimeout(resolve, wait))
    if (current !== run) { return false }
  }
  fromAccount = false
  const sound = await prepareSound(id)
  if (current === run) { fromAccount = !!sound.isFromAccount }
  // Both have one address scheme, and a video that leaves takes it with itself
  while (document.querySelector('video.player')) { await new Promise(resolve => setTimeout(resolve, 50)) }
  if (current !== run) { return false }

  const loader = await getPlayer()
  if (current !== run) { return false }
  stream?.cleanup()
  stream = sound.sabrData ? setupSabrScheme(sound.sabrData, () => loader, () => loader.getManifest(), noSize, noSize) : null
  stream?.onReloadOnce(() => {
    if (current === run) { reportError(new Error('YouTube wants a new session')) }
  })
  try {
    await loader.load(sound.uri, position, sound.type)
  } catch (error) {
    if (current !== run) { return false }
    throw error
  }
  if (current !== run) { return false }

  isOpen = true
  setGain(audio, 'loudness', loudnessGain(sound.loudness))
  await audio.play()
  return true
}

/** Whether the song that was opened last came through the account */
export const isFromAccount = () => fromAccount

/** The addresses do not work any more @param {string} id */
export function forgetSound(id) { prepared.delete(id) }

/** Gives the address scheme back before a video takes it */
export function closeSound() {
  run++
  audio.pause()
  stream?.cleanup()
  stream = null
  isOpen = false
  player?.unload()
}

export const pauseSound = () => audio.pause()
export const resumeSound = () => audio.play()
/** @param {number} seconds */
export function seekSound(seconds) { audio.currentTime = seconds }
export const getPosition = () => audio.currentTime
export const getDuration = () => audio.duration
export const isSoundOpen = () => isOpen
