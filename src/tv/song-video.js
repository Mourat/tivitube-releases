/**
 * The whole music video of a song (owner's wish).
 * The sound plays on its own as for every song, see src/android/music/sound.js. Here only the picture is loaded, and it follows the sound.
 */

import { noteFailure } from '../renderer/helpers/player/connection-loss'
import { getSabrFormats } from '../renderer/helpers/player/sabr-start'
import { buildFormatId } from '../renderer/helpers/player/SabrManifestParser'
import { searchMusic, getSongMix } from '../android/music/api'
import { chooseClipFormat } from '../android/music/clip-rules'
import { findClip } from '../android/music/search-order'
import { getPosition, getSource as getKnown, SongError } from '../android/music/sound'
import { getRequest, getSource, readTrack } from '../android/tracks'
import { nextPiece, oldPieces, speedFor } from './song-video-rules'

/** shortcut: H.264 ends at 1080 lines, take VP9 when a clip in 4K is wanted */
const LINES = 1080
/** In milliseconds */
const TICK = 250

/** The pauses before the next tries while there is no connection */
const BREAKS = [1000, 2000, 5000, 10_000, 20_000, 30_000]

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
  return findClip(song, shelves.flatMap(({ items }) => items)) ?? ''
}

/** @param {import('../android/tracks').Source} source @param {string} without a kind of file that does not play */
async function openTrack(source, without) {
  const { duration, formats: all } = getSabrFormats(source.info)
  const formats = without ? all.filter(({ mimeType }) => !mimeType.startsWith(without)) : all
  const format = chooseClipFormat(formats, LINES)
  const sound = formats.find(({ mimeType }) => mimeType.startsWith('audio'))
  if (!format || !sound) { throw new SongError('No picture that every device plays') }
  const ids = [sound, format].map(buildFormatId)
  // With a session of its own: a refusal must not stop the music
  const request = getRequest(source, ids)
  return { ...await readTrack(format, ids[1], 'video', duration, request), request, source }
}

/**
 * @param {HTMLVideoElement} video
 * @param {string} id of the video, whose sound plays
 * @param {AbortSignal} signal ends it
 * @param {() => void} onShown the first picture is there
 * @param {string} [without] a kind of file that this video does not play in, as "video/mp4"
 * @returns {Promise<void>} when it has ended. Fails when YouTube does not give the video
 */
export async function followSound(video, id, signal, onShown, without = '') {
  let source = await getKnown(id)
  let refusals = 0
  let breaks = 0
  let withAccount

  /**
   * What the next try needs. Fails when another one would only bring a block
   * @param {Error} error
   */
  const recover = async (error) => {
    if (signal.aborted || error instanceof SongError) { throw error }
    const isLost = error instanceof TypeError && error.message === 'Failed to fetch'
    if (isLost && breaks < BREAKS.length) {
      await wait(BREAKS[breaks++])
      return
    }
    // YouTube ends a session sometimes. When a new one is refused too, the last try goes the other way
    const isLast = refusals > 0
    if (isLost || refusals > 1 || (isLast && !source?.isFromAccount)) { throw error }
    noteFailure({ video: id, time: Math.round(getPosition()), code: error.code, account: !!source?.isFromAccount, reason: error.message, then: isLast ? 'without the account' : 'new session' })
    refusals++
    if (isLast) { withAccount = false }
    source = null
  }

  const open = async () => {
    while (true) {
      try {
        source ??= await getSource(id, withAccount)
        return await openTrack(source, without)
      } catch (error) {
        await recover(error)
      }
    }
  }

  let track = await open()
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

  let { pieces } = track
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
    while (!signal.aborted) {
      if (video.error) { throw video.error }
      if (track.source !== source) {
        const before = track
        track = await open()
        if (signal.aborted) { return }
        if (track.format.itag !== before.format.itag) {
          ({ pieces } = track)
          loaded.clear()
          buffer.changeType(track.format.mimeType)
          await change(() => buffer.appendBuffer(track.init))
        }
      }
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
        refusals = breaks = 0
      } catch (error) {
        await recover(error)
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
