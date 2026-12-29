/** @param {string} codec */
const familyOf = (codec) => codec.split('.', 1)[0].replace('vp09', 'vp9')

/** The quality as the player limits it, see getPlayerConfig(). A wide film of 1920x818 is 1080 too */
const qualityOf = ({ width, height }) => Math.max(Math.min(width, height), Math.round(Math.max(width, height) * 9 / 16))

/**
 * What the player has chosen: the format of the sound, and the codec for each size of the picture.
 * The codec depends on the decoders of the device, and the player takes a different one for each size.
 * @typedef {{ audio: number, codecs: Record<number, string> }} Choice
 */

/**
 * @param {Choice | null} choice
 * @param {{ width: number, height: number, videoCodec: string, originalAudioId: string }} track the one that plays
 * @returns {Choice}
 */
export function addChoice(choice, track) {
  return { audio: parseInt(track.originalAudioId), codecs: { ...choice?.codecs, [qualityOf(track)]: familyOf(track.videoCodec) } }
}

/**
 * Tells which formats the player will ask for first: the best picture within the quality, see getPlayerConfig()
 * @param {import('./SabrManifestParser').SabrManifest['formats']} formats
 * @param {number} quality
 * @param {Choice | null} choice
 * @returns {[object, object] | null} the sound and the picture. Null: not clear
 */
export function chooseFormats(formats, quality, choice) {
  const sounds = formats.filter(({ itag, isDrc, isVoiceBoost }) => itag === choice?.audio && !isDrc && !isVoiceBoost)
  const audio = sounds.find(({ isOriginal }) => isOriginal) ?? sounds[0]

  const pictures = formats.filter(format => format.width && qualityOf(format) <= quality)
  const best = Math.max(...pictures.map(qualityOf))
  const [video] = pictures
    .filter(format => qualityOf(format) === best && familyOf(format.mimeType.match(/codecs="([^",]+)/)[1]) === choice?.codecs?.[best])
    .sort((a, b) => b.bitrate - a.bitrate)

  return audio && video ? [audio, video] : null
}
