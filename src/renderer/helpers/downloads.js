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

/** YouTube sends a whole file slowly, and its parts at full speed */
const PART = 5_000_000

/**
 * @param {import('googlevideo/shared-types').SabrFormat & { url: string }} format
 * @param {AbortSignal} signal
 * @returns {ReadableStream<Uint8Array>}
 */
function openFile({ url, contentLength }, signal) {
  const size = contentLength || Infinity
  let at = 0
  return new ReadableStream({
    async pull(controller) {
      const end = Math.min(at + PART, size) - 1
      const response = await fetch(url, { headers: { Range: `bytes=${at}-${end}` }, signal })
      if (!response.ok) { throw new Error(`Answer ${response.status}`) }
      const data = new Uint8Array(await response.arrayBuffer())
      // Without the header the whole file comes at once
      const isLast = response.status === 200 || at + data.length >= size || data.length < PART
      at += data.length
      if (data.length > 0) { controller.enqueue(data) }
      if (isLast) { controller.close() }
    }
  }, { highWaterMark: 1 })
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
