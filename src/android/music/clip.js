/**
 * A short part of the video of a song, over and over behind the player (owner's wish, after Yandex Music).
 * The lists of YouTube Music name the official videos (`clipId`), for other songs what the sound has loaded anyway tells it. The clip itself is loaded only when the user wants it.
 */

import { computed, ref, shallowReactive, watch } from 'vue'

import { buildFormatId } from '../../renderer/helpers/player/SabrManifestParser'
import { getSabrFormats, hasSabr } from '../../renderer/helpers/player/sabr-start'
import store from '../../renderer/store/index'
import { ask, listen } from '../bridge'
import { getSource } from '../offline/load'
import { getRequest, readTrack } from '../relay'
import { chooseClipFormat, choosePieces, hasRateOfMovement, isMoving } from './clip-rules'
import { music, song } from './player'
import { getSource as getKnown } from './sound'

/** Small pictures of the video that are compared */
const PICTURES = 8
/** How long the cover is there before a clip starts by itself. A song that is skipped sooner costs no request */
const COVER_TIME = 5000

export const clip = shallowReactive({
  /** The song that has one */
  id: '',
  /** For this song, until the player is closed */
  isWanted: false,
  isShown: false
})
export const hasClip = computed(() => !!song.value && clip.id === song.value.videoId)

const isAppShown = ref(true)
listen('shown', (isShown) => { isAppShown.value = isShown })
export const isClipGoing = computed(() => music.isPlaying && isAppShown.value)

/** @type {Map<string, Promise<boolean>>} */
const checked = new Map()

// Only on the page of the player, and after the sound, which must not wait for this
watch(() => music.isOpen && isClipGoing.value && !music.isLoading ? song.value.videoId : '', async (id) => {
  if (!id || clip.id === id || !navigator.onLine) { return }
  if (song.value.clipId) {
    clip.id = id
    return
  }
  if (!checked.has(id)) {
    checked.set(id, check(id).catch((error) => {
      console.warn('Not known whether the song has a video', error)
      return false
    }))
  }
  if (await checked.get(id) && song.value?.videoId === id) { clip.id = id }
})

/** Each try is several requests to YouTube, so after a failure only a press starts a clip */
let hasFailed = false

export function wantClip() {
  hasFailed = false
  clip.isWanted = true
}

export function failClip() {
  hasFailed = true
  clip.isWanted = false
}

// The player opens with the cover each time (owner's wish)
watch([() => song.value?.videoId, () => music.isOpen], () => { clip.isWanted = false })

watch(() => store.getters.getClipAutoplay && music.isOpen && isClipGoing.value && !music.isLoading && hasClip.value ? song.value.videoId : '', (id, _, onCleanup) => {
  if (!id || hasFailed) { return }
  const timer = setTimeout(() => { clip.isWanted = true }, COVER_TIME)
  onCleanup(() => clearTimeout(timer))
})

/** @param {string} id */
async function check(id) {
  const source = await getKnown(id)
  if (!source) { return false }
  const { storyboards, streaming_data: { adaptive_formats: formats } } = source.info
  if (!hasRateOfMovement(formats.map(format => ({ mimeType: format.mime_type, width: format.width, height: format.height, rate: format.average_bitrate ?? format.bitrate })))) { return false }

  // One sheet with small pictures of the whole video, the same as over the seek bar. Invidious gives none here
  const sheet = storyboards?.boards?.[0]
  if (!sheet) { return !hasSabr(source.info) }
  const { type, body } = await ask('fetch', { method: 'GET', url: sheet.template_url.replace('$M', '0'), headers: {} })
  const image = new Image()
  image.src = `data:${type.split(';')[0]};base64,${body}`
  await image.decode()
  const { columns, rows, thumbnail_width: width, thumbnail_height: height, thumbnail_count: count } = sheet
  const canvas = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })
  return isMoving(Array.from({ length: PICTURES }, (_, i) => {
    const place = Math.floor(Math.min(count, columns * rows) * (i + 1) / (PICTURES + 1))
    canvas.drawImage(image, -(place % columns) * width, -Math.floor(place / columns) * height)
    return canvas.getImageData(0, 0, width, height).data
  }))
}

/** The last one, for a player that is closed and opened again @type {{ id: string, parts: ReturnType<typeof load> } | null} */
let loaded = null

/** @param {string} id of the song @param {string} [clipId] of its video, often the same */
async function load(id, clipId = id) {
  const source = (clipId === id && await getKnown(id)) || await getSource(clipId)
  const { duration, formats } = getSabrFormats(source.info)
  const format = chooseClipFormat(formats)
  const sound = formats.find(({ mimeType }) => mimeType.startsWith('audio'))
  const ids = [sound, format].map(buildFormatId)
  // With a session of its own: a refusal must not stop the music
  const request = getRequest(source, ids)
  const { init, pieces } = await readTrack(format, ids[1], 'video', duration, request)
  const chosen = choosePieces(pieces, Math.random())
  const parts = [init]
  for (const piece of chosen) { parts.push(await request(piece.getUris()[0], piece.startByte, piece.endByte)) }
  return { mimeType: format.mimeType, start: chosen[0].startTime, parts }
}

/** @param {HTMLVideoElement} video @param {import('./parse').Song} song @returns {Promise<void>} when the first picture is there */
export async function openClip(video, { videoId: id, clipId }) {
  if (loaded?.id !== id) {
    const current = loaded = { id, parts: load(id, clipId) }
    current.parts.catch(() => { if (loaded === current) { loaded = null } })
  }
  const { mimeType, start, parts } = await loaded.parts

  const media = new MediaSource()
  const address = URL.createObjectURL(media)
  video.src = address
  await once(media, 'sourceopen')
  URL.revokeObjectURL(address)
  const buffer = media.addSourceBuffer(mimeType)
  buffer.timestampOffset = -start
  for (const part of parts) {
    buffer.appendBuffer(part)
    await once(buffer, 'updateend')
  }
  media.endOfStream()
  if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) { await once(video, 'loadeddata') }
}

/** @param {EventTarget} target @param {string} name */
const once = (target, name) => new Promise((resolve, reject) => {
  target.addEventListener(name, resolve, { once: true })
  target.addEventListener('error', () => reject(new Error(`No ${name}`)), { once: true })
})
