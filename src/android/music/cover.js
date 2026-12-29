import { ask } from '../bridge'
import { mainColor } from './cover-color'
import { resizePicture } from './parse'

const COLOR_SIZE = 32

/** @param {HTMLImageElement | HTMLVideoElement} source @returns {string} the hue and the saturation for hsl() */
export function colorOf(source) {
  const canvas = new OffscreenCanvas(COLOR_SIZE, COLOR_SIZE).getContext('2d')
  canvas.drawImage(source, 0, 0, COLOR_SIZE, COLOR_SIZE)
  const { hue, saturation } = mainColor(canvas.getImageData(0, 0, COLOR_SIZE, COLOR_SIZE).data)
  return `${hue} ${saturation}%`
}

/** @param {string} picture @returns {Promise<string>} the hue and the saturation for hsl(), grey when there is no answer */
export async function colorOfCover(picture) {
  try {
    const image = new Image()
    if (picture.startsWith(location.origin)) {
      // A saved cover: only the pages can reach it
      image.src = picture
    } else {
      // Asked for by the app: a page may not read the pixels of another site
      const { type, body } = await ask('fetch', { method: 'GET', url: resizePicture(picture, 60), headers: {} })
      image.src = `data:${type.split(';')[0]};base64,${body}`
    }
    await image.decode()
    return colorOf(image)
  } catch (error) {
    console.warn('No colour of the cover', error)
    return '0 0%'
  }
}
