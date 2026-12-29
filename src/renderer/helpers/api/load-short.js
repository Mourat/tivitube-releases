import { loadSabrStart } from '../player/sabr-start'
import { getLocalVideoInfo } from './local'

/**
 * A short that comes later: its addresses, and then its first seconds
 * @param {string} id
 */
export async function loadShort(id) {
  const video = await getLocalVideoInfo(id)
  loadSabrStart(video).catch(error => console.warn('The start of the next short did not load', error))
  return video
}
