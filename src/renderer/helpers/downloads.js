import { SabrStream } from 'googlevideo/sabr-stream'
import { EnabledTrackTypes } from 'googlevideo/utils'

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
    return new Uint8Array(await new Response(audioStream).arrayBuffer())
  } catch (error) {
    stream.abort()
    throw error
  }
}

/**
 * @param {string} videoId
 * @param {import('../views/Watch/Watch').SabrData} sabrData
 */
export function createStream(videoId, sabrData) {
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
