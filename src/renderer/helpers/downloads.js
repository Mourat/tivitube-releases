import { SabrStream } from 'googlevideo/sabr-stream'
import { EnabledTrackTypes } from 'googlevideo/utils'

import { openFile } from './open-file'

/** @param {import('googlevideo/shared-types').SabrFormat} format */
const isMp4 = (format) => /^(?:video|audio)\/mp4/.test(format.mimeType ?? '') && !format.isDrc

/**
 * The MP4 formats, one for each height. H.264 plays everywhere, so AV1 is used only where there is nothing else.
 * @param {import('googlevideo/shared-types').SabrFormat[]} formats
 */
export function getVideoFormats(formats) {
  const byHeight = new Map()

  for (const format of formats) {
    if (!format.hasVideo || !isMp4(format)) { continue }

    const other = byHeight.get(format.height)
    const isH264 = format.mimeType.includes('avc1')
    if (!other || (isH264 && !other.mimeType.includes('avc1')) ||
      (isH264 === other.mimeType.includes('avc1') && format.bitrate > other.bitrate)) {
      byHeight.set(format.height, format)
    }
  }

  return [...byHeight.values()].sort((a, b) => b.height - a.height)
}

/**
 * The sound in the smallest format, for a service that only listens to the words
 * @param {string} videoId
 * @param {import('../views/Watch/Watch').SabrData} sabrData
 * @returns {Promise<Uint8Array>}
 */
export async function loadSound(videoId, sabrData) {
  const audio = sabrData.formats.filter(format => format.hasAudio && !format.hasVideo && !format.isDrc)
  const original = audio.filter(format => format.isOriginal)
  const audioFormat = (original.length > 0 ? original : audio).sort((a, b) => a.bitrate - b.bitrate)[0]

  const stream = createStream(videoId, sabrData)
  try {
    const { audioStream } = stream.start({
      videoFormat: getVideoFormats(sabrData.formats).at(-1),
      audioFormat,
      enabledTrackTypes: EnabledTrackTypes.AUDIO_ONLY,
      isPostLiveDvr: false
    })
    // Not through a Response: it hides the answer of YouTube behind "Failed to fetch"
    const reader = audioStream.getReader()
    const parts = []
    for (let part = await reader.read(); !part.done; part = await reader.read()) { parts.push(part.value) }
    return new Uint8Array(await new Blob(parts).arrayBuffer())
  } catch (error) {
    stream.abort()
    throw error
  }
}

/** The same for formats that have addresses of their own, as the account gets them */
function createFileStream() {
  const loading = new AbortController()
  return {
    abort: () => loading.abort(),
    start: ({ videoFormat, audioFormat, enabledTrackTypes }) => ({
      videoStream: enabledTrackTypes === EnabledTrackTypes.AUDIO_ONLY ? null : openFile(videoFormat, loading.signal),
      audioStream: openFile(audioFormat, loading.signal)
    })
  }
}

/**
 * @param {string} videoId
 * @param {import('../views/Watch/Watch').SabrData} sabrData
 */
export function createStream(videoId, sabrData) {
  if (!sabrData.url) { return createFileStream() }

  return new SabrStream({
    videoId,
    // Without this wrapper the browser refuses the call
    fetchFunction: (...args) => fetch(...args),
    serverAbrStreamingUrl: sabrData.url,
    videoPlaybackUstreamerConfig: sabrData.ustreamerConfig,
    clientInfo: sabrData.clientInfo,
    poToken: sabrData.poToken,
    formats: sabrData.formats
  })
}
