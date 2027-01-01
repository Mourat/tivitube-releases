/**
 * The whole music video of a song (owner's wish).
 * The sound plays on its own as for every song, see src/android/music/sound.js. Here only the picture is loaded, and it follows the sound.
 */

import { getSabrFormats } from '../renderer/helpers/player/sabr-start'
import { buildFormatId } from '../renderer/helpers/player/SabrManifestParser'
import { searchMusic, getSongMix } from '../android/music/api'
import { chooseClipFormat } from '../android/music/clip-rules'
import { isSameSong } from '../android/music/search-order'
import { getPosition, getSource as getKnown } from '../android/music/sound'
import { getRequest, getSource, readTrack } from '../android/tracks'
import { nextPiece, oldPieces, speedFor } from './song-video-rules'

/** shortcut: H.264 ends at 1080 lines, take VP9 when a clip in 4K is wanted */
const LINES = 1080
/** In milliseconds */
const TICK = 250

const wait = (time) => new Promise(resolve => setTimeout(resolve, time))
const once = (target, name) => new Promise(resolve => target.addEventListener(name, resolve, { once: true }))

/** @type {Map<string, Promise<string>>} song and its video, empty: it has none */
const found = new Map()

/**
 * Asked only when the user wants the video. YouTube Music names it beside the song, else the search may know one of the same name
 * @param {import('../android/music/parse').Song} song
 * @returns {Promise<string>} empty: there is none
 */
export async function findVideo(song) {
  const { clipId, videoId } = song
  if (clipId) { return clipId }
  if (!found.has(videoId)) {
    const search = searchVideo(song)
    found.set(videoId, search)
    search.catch(() => found.delete(videoId))
  }
  return found.get(videoId)
}

/** @param {import('./parse').Song} song */
async function searchVideo(song) {
  const { songs } = await getSongMix(song.videoId)
  const { clipId } = songs.find(({ videoId }) => videoId === song.videoId) ?? {}
  if (clipId) { return clipId }
  const { shelves } = await searchMusic(`${song.artist} ${song.title}`)
  return shelves.flatMap(({ items }) => items).find(item => item.clipId && isSameSong(item, song))?.clipId ?? ''
}

/** @param {import('../android/tracks').Source} source */
async function openTrack(source) {
  const { duration, formats } = getSabrFormats(source.info)
  const format = chooseClipFormat(formats, LINES)
  const sound = formats.find(({ mimeType }) => mimeType.startsWith('audio'))
  if (!format || !sound) { throw new Error('No picture that every device plays') }
  const ids = [sound, format].map(buildFormatId)
  // With a session of its own: a refusal must not stop the music
  const request = getRequest(source, ids)
  return { ...await readTrack(format, ids[1], 'video', duration, request), request }
}

/**
 * @param {HTMLVideoElement} video
 * @param {string} id of the video, whose sound plays
 * @param {AbortSignal} signal ends it
 * @param {() => void} onShown the first picture is there
 * @returns {Promise<void>} when it has ended. Fails when YouTube does not give the video
 */
export async function followSound(video, id, signal, onShown) {
  let track = await openTrack(await getKnown(id) ?? await getSource(id))
  const media = new MediaSource()
  const address = URL.createObjectURL(media)
  video.src = address
  await once(media, 'sourceopen')
  URL.revokeObjectURL(address)
  const buffer = media.addSourceBuffer(track.format.mimeType)
  const change = async (act) => {
    act()
    await once(buffer, 'updateend')
  }
  await change(() => buffer.appendBuffer(track.init))

  const { pieces } = track
  const loaded = new Set()
  let isShown = false
  const timer = setInterval(() => {
    const time = getPosition()
    const speed = speedFor(time, video.currentTime)
    if (speed !== null) {
      video.playbackRate = speed
      if (!isShown && !video.seeking && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        isShown = true
        onShown()
      }
    } else if (!video.seeking && [...loaded].some(i => pieces[i].startTime <= time && pieces[i].endTime > time)) {
      video.currentTime = time
    }
  }, TICK)

  try {
    let isRenewed = false
    while (!signal.aborted) {
      const time = getPosition()
      const next = nextPiece(pieces, loaded, time)
      if (next < 0) {
        await wait(TICK)
        continue
      }
      let data
      try {
        const { startByte, endByte } = pieces[next]
        data = await track.request(pieces[next].getUris()[0], startByte, endByte)
        isRenewed = false
      } catch (error) {
        // YouTube ends a session sometimes. More tries would only bring a block
        if (isRenewed || signal.aborted) { throw error }
        isRenewed = true
        track = await openTrack(await getSource(id))
        continue
      }
      if (signal.aborted) { return }

      for (const old of oldPieces(pieces, loaded, time)) {
        loaded.delete(old)
        await change(() => buffer.remove(pieces[old].startTime, pieces[old].endTime))
      }
      await change(() => buffer.appendBuffer(data))
      loaded.add(next)
    }
  } finally {
    clearInterval(timer)
  }
}
