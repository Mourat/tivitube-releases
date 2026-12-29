import { loadSabrStart } from '../player/sabr-start'
import { getLocalVideoInfo } from './local'

/**
 * A video that the user opens later: its addresses, and its first seconds,
 * which YouTube gives only after the time that its advertising would take
 * @param {string} id
 */
export async function loadVideo(id) {
  const video = await getLocalVideoInfo(id)
  const waitForAds = () => new Promise(resolve => setTimeout(resolve, Math.max(video.adEndTimeUnixMs - Date.now(), 0)))
  const start = loadSabrStart(video)
    .catch(error => { console.warn('The start of the video did not load', error) })
    .then(isLoaded => isLoaded ? undefined : waitForAds())
  return { video, start }
}
