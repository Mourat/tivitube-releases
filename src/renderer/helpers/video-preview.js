import { ref } from 'vue'

import store from '../store/index'
import { invidiousGetVideoInformation } from './api/invidious'
import { isRefused } from './api/kept-session'
import { getLocalVideoInfo } from './api/local'
import { getPreloadedShort, preloadShort } from './api/shorts'

/** The choice stays for the next previews */
export const previewHasSound = ref(false)

/** YouTube has refused this address: more requests would only make the block longer */
let refusedUntil = 0

/**
 * One request for each preview. The answer is kept, so opening the video afterwards asks for nothing.
 * @param {string} id
 * @returns {Promise<{ url: string, startAt: number, loudness: number } | null>}
 */
export async function loadPreview(id) {
  if (!process.env.SUPPORTS_LOCAL_API || store.getters.getBackendPreference !== 'local') {
    const { formatStreams: [format] } = await invidiousGetVideoInformation(id)
    return format ? { url: format.url, startAt: 0, loudness: 0 } : null
  }

  if (Date.now() < refusedUntil) { return null }
  if (!getPreloadedShort(id)) { preloadShort(id, getLocalVideoInfo) }
  const { info, adEndTimeUnixMs = 0 } = await getPreloadedShort(id)

  const { status } = info.playability_status
  if (isRefused(info.playability_status)) { refusedUntil = Date.now() + 60 * 60 * 1000 }
  if (status !== 'OK' || info.basic_info.is_live) { return null }

  // The only format with picture and sound in one file, 360p
  const url = info.streaming_data?.formats[0]?.freeTubeUrl
  return url
    ? { url, startAt: adEndTimeUnixMs, loudness: info.player_config?.audio_config?.loudness_db ?? 0 }
    : null
}
