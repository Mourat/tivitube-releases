import { getShortPicture } from '../api/shorts'

/**
 * The picture of the player before the video moves. With the account YouTube names only one of 480 pixels.
 * @param {string} videoId
 * @param {{ url: string, width: number } | undefined} named the largest one that YouTube names
 * @param {boolean} isShort
 * @param {(url: string) => void} show called again when YouTube has no large one
 */
export function choosePoster(videoId, named, isShort, show) {
  const large = isShort
    ? getShortPicture(videoId)
    : named?.width >= 1280 ? named.url : `https://i.ytimg.com/vi/${videoId}/hq720.jpg`
  show(large)

  if (!named || large === named.url) { return }

  const image = new Image()
  // As for the cards: a picture that is missing comes as a grey one, 120 pixels wide
  image.onload = () => { if (image.naturalWidth <= 120) { show(named.url) } }
  image.onerror = () => show(named.url)
  image.src = large
}
