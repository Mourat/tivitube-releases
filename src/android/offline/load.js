/** Loads the files of one video or song: the tracks as YouTube has them, and the pictures */

import { buildSabrFormat, EnabledTrackTypes } from 'googlevideo/utils'

import i18n from '../../renderer/i18n/index'
import store from '../../renderer/store/index'
import { convertInvidiousToLocalFormat, invidiousGetVideoInformation } from '../../renderer/helpers/api/invidious'
import { isRefused } from '../../renderer/helpers/api/kept-session'
import { getLocalVideoInfo } from '../../renderer/helpers/api/local'
import { createStream, getAudioFormat, getVideoFormats } from '../../renderer/helpers/downloads'
import { getSabrData, hasSabr } from '../../renderer/helpers/player/sabr-start'
import { ask, toBase64 } from '../bridge'
import { chooseCaptions, readCues } from './captions'
import { chooseFormat, fileOf } from './rules'

/** Each piece is a message to the Android part */
const PIECE = 1024 * 1024
/** In milliseconds, after YouTube did not give the subtitles */
const CAPTIONS_WAIT = 5000

/** `isBlocked`: YouTube gives nothing at all now, to this session or to this address */
export class SourceError extends Error {
  constructor(message, isBlocked) {
    super(message)
    this.isBlocked = isBlocked
  }
}

/** @param {string} id @returns {Promise<import('../relay').Source>} */
export async function getSource(id) {
  if (store.getters.getBackendPreference !== 'invidious') {
    const source = await getLocalVideoInfo(id)
    const { playability_status: playability, basic_info: basic } = source.info
    if (playability.status !== 'OK' || !hasSabr(source.info)) { throw new SourceError(playability.reason ?? playability.status, isRefused(playability)) }
    if (basic.is_live) { throw new SourceError('A live stream has no end') }
    return source
  }

  const result = await invidiousGetVideoInformation(id)
  const info = {
    captions: { caption_tracks: result.captions?.map(caption => ({ base_url: new URL(caption.url, store.getters.getCurrentInvidiousInstanceUrl).href, name: { text: caption.label }, language_code: caption.language_code })) },
    basic_info: { title: result.title, author: result.author, channel_id: result.authorId, short_description: result.description, duration: result.lengthSeconds },
    streaming_data: { adaptive_formats: result.adaptiveFormats.map(format => convertInvidiousToLocalFormat({ ...format, bitrate: parseInt(format.bitrate) })) }
  }
  return { info }
}

/** @param {string} id @param {{ info: object, poToken?: string, clientInfo?: object }} source @param {object[]} chosen the formats, the sound last */
function openStreams(id, { info, poToken, clientInfo }, chosen) {
  if (!hasSabr(info)) {
    const loading = new AbortController()
    return {
      abort: () => loading.abort(),
      streams: chosen.map(async ({ url }) => {
        const response = await fetch(url, { signal: loading.signal })
        if (!response.ok) { throw new Error(`Answer ${response.status}`) }
        return response.body
      })
    }
  }

  const sabrData = getSabrData(info, poToken, clientInfo)
  const stream = createStream(id, sabrData)
  const [picture, sound] = chosen.length > 1 ? chosen : [null, chosen[0]]
  const { videoStream, audioStream } = stream.start({
    // YouTube wants the name of a picture too, and sends none
    videoFormat: picture ?? getVideoFormats(sabrData.formats).at(-1),
    audioFormat: sound,
    enabledTrackTypes: picture ? EnabledTrackTypes.VIDEO_AND_AUDIO : EnabledTrackTypes.AUDIO_ONLY,
    isPostLiveDvr: false
  })
  return { abort: () => stream.abort(), streams: picture ? [videoStream, audioStream] : [audioStream] }
}

/** @param {string} file @param {ReadableStream<Uint8Array>} stream @param {(bytes: number) => void} onWritten */
async function write(file, stream, onWritten) {
  let parts = []
  let waiting = 0
  let size = 0
  const flush = async () => {
    await ask('offlineAppend', { file, data: await toBase64(parts) })
    onWritten(waiting)
    size += waiting
    parts = []
    waiting = 0
  }
  for await (const data of stream) {
    parts.push(data)
    waiting += data.length
    if (waiting >= PIECE) { await flush() }
  }
  if (waiting > 0) { await flush() }
  return size
}

/**
 * @param {import('./rules').Item} item
 * @param {object | null} opened what the page of the video has loaded already
 * @param {{ onProgress: (part: number) => void, onStart: (abort: () => void) => void }} handlers
 * @returns {Promise<Partial<import('./rules').Item>>}
 */
export async function loadItem(item, opened, { onProgress, onStart }) {
  const source = opened ?? await getSource(item.id)
  const { info } = source
  const { basic_info: basic, streaming_data: { adaptive_formats: known } } = info
  // Its formats are in the same order
  const formats = hasSabr(info) ? getSabrData(info, source.poToken, source.clientInfo).formats : known.map((format) => ({ ...buildSabrFormat(format), url: format.url }))

  const isVideo = item.kind === 'video'
  const picture = isVideo ? chooseFormat(getVideoFormats(formats), item.height) : null
  const sound = getAudioFormat(formats)
  if (!sound || (isVideo && !picture)) { throw new SourceError('Nothing that this phone can keep') }

  const chosen = isVideo ? [picture, sound] : [sound]
  const total = chosen.reduce((sum, { contentLength }) => sum + (contentLength ?? 0), 0) || Infinity
  const { streams, abort } = openStreams(item.id, source, chosen)
  onStart(abort)
  let written = 0
  try {
    await Promise.all(chosen.map(async (format, i) => {
      const size = await write(fileOf(item, format === sound ? 'sound' : 'video'), await streams[i], (bytes) => {
        written += bytes
        onProgress(Math.min(written / total, 1))
      })
      // A part that is missing would move all places behind it
      if (format.contentLength && size !== format.contentLength) { throw new Error(`${size} of ${format.contentLength} bytes came`) }
      if (size === 0) { throw new Error('An empty file came') }
    }))
  } catch (error) {
    abort()
    throw error
  }

  const extras = await loadExtras(item)
  const captionsState = isVideo ? await loadCaptions(item, info) : undefined
  if (isVideo && !['none', 'failed'].includes(captionsState)) { extras.push('captions') }

  return {
    author: item.author || basic.author,
    authorId: item.authorId ?? basic.channel_id,
    description: isVideo ? basic.short_description ?? '' : undefined,
    duration: Math.min(...chosen.map(format => format.approxDurationMs)) / 1000,
    loudness: info.player_config?.audio_config?.loudness_db ?? known[formats.indexOf(sound)].loudness_db,
    size: written,
    length: basic.duration,
    extras,
    captionsState,
    // Seldom known
    voiceState: sound.language?.startsWith('ru') ? 'russian' : undefined,
    tracks: chosen.map((format) => {
      const { mime_type: mimeType, bitrate, width, height, fps, audio_sample_rate: audioSampleRate, init_range: init, index_range: index } = known[formats.indexOf(format)]
      return { mimeType, bitrate, width, height, frameRate: fps, audioSampleRate, init: `${init.start}-${init.end}`, index: `${index.start}-${index.end}` }
    })
  }
}

/**
 * One after another: YouTube soon refuses many at once
 * @param {import('./rules').Item} item
 * @param {object} info
 * @returns {Promise<import('./rules').Item['captionsState']>}
 */
export async function loadCaptions(item, info) {
  const { locale, t } = i18n.global
  const chosen = chooseCaptions(info.captions, locale.value ?? locale)
  const kept = []
  for (const { url, label, language, translation } of chosen) {
    const load = async () => {
      const response = await fetch(url)
      if (!response.ok) { throw new Error(`Answer ${response.status}`) }
      const cues = readCues(await response.text())
      if (cues.length === 0) { throw new Error('No subtitles came') }
      return cues
    }
    try {
      const cues = await load().catch(async () => {
        await new Promise(resolve => setTimeout(resolve, CAPTIONS_WAIT))
        return load()
      })
      kept.push({ label: translation ? t('Video.Player.TranslatedCaptionTemplate', { language: translation, originalLanguage: label }) : label, language, cues })
    } catch (error) {
      console.warn('Not kept: subtitles', language, item.id, error)
    }
  }
  if (kept.length === 0) { return chosen.length === 0 ? 'none' : 'failed' }

  const file = fileOf(item, 'captions')
  await ask('offlineRemove', { files: [file] })
  await ask('offlineAppend', { file, data: await toBase64([JSON.stringify(kept)]) })
  return kept.length < chosen.length ? 'partial' : undefined
}

/** The video plays without them too */
async function loadExtras(item) {
  const extras = []
  const load = async (part, url) => {
    if (!url) { return }
    try {
      await ask('offlineLoad', { file: fileOf(item, part), url })
      extras.push(part)
    } catch (error) {
      console.warn('Not kept:', part, item.id, error)
    }
  }
  await Promise.all([load('picture', item.picture), load('author', item.authorPicture)])
  return extras
}
