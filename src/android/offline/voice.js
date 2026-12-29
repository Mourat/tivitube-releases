/**
 * The Russian voice-over of a saved video. It comes after the video, because Yandex may need minutes to make it.
 * This file has no imports, so that the tests can use it.
 */

/** The limit of the service, in seconds */
const MAX_DURATION = 4 * 60 * 60

/**
 * Whether the voice of a saved video has to be loaded, also after the app was closed in the middle
 * @param {import('./rules').Item} item
 */
export const needsVoice = ({ kind, state, voice = 'off', voiceState, extras }) => kind === 'video' && state === 'done' && voice !== 'off' &&
  (voiceState === 'waiting' || (!voiceState && !extras?.includes('voice')))

/**
 * @param {import('./rules').Item} item
 * @param {object} parts
 * @param {(videoId: string, duration: number, isLive: boolean) => Promise<import('../../main/voice-over-api').Translation>} parts.translate
 * @param {(order: { videoId: string, duration: number, isLive: boolean, audio?: Uint8Array }) => Promise<boolean>} parts.order waits until Yandex has the translation
 * @param {() => Promise<Uint8Array>} parts.getSound the sound of the saved video, for a translation that does not exist yet
 * @param {(url: string, isLive: boolean) => Promise<void>} parts.keep
 * @returns {Promise<'ready' | 'russian' | 'failed'>}
 */
export async function fetchVoice(item, { translate, order, getSound, keep }) {
  // The same number as on the page of the video, Yandex gets it with each question
  const duration = item.length ?? Math.round(item.duration)
  if (duration > MAX_DURATION) { return 'failed' }
  const isLive = item.voice === 'live'

  let answer = await translate(item.id, duration, isLive)
  if (answer.language === 'ru') { return 'russian' }
  // The ordinary voice is kept until the live ones are ready
  if (answer.url) { await keep(answer.url, answer.isLive) }
  const hasOrdinary = !!answer.url

  if ((!answer.url || (isLive && !answer.isLive)) && (answer.canOrder || answer.isLater)) {
    await order({ videoId: item.id, duration, isLive, audio: answer.canOrder ? await getSound() : undefined })
    answer = await translate(item.id, duration, isLive)
    if (answer.language === 'ru') { return 'russian' }
    if (answer.url && (!hasOrdinary || answer.isLive)) { await keep(answer.url, answer.isLive) }
  }
  return hasOrdinary || answer.url ? 'ready' : 'failed'
}
