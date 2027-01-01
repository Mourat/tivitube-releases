import { forgetSession } from './kept-session.js'

const HOUR = 60 * 60 * 1000
let accountRefusedUntil = 0
/** YouTube's TV app may not know the value that the browser sends */
let canSkipAds = true

/** @returns {boolean} whether videos are asked for with the account. Else, and when that fails, without it */
export const isAccountAllowed = (now = Date.now()) => now >= accountRefusedUntil

/**
 * YouTube can say that a video is fine and then refuse its pieces (403). A new session mostly helps. When it did not,
 * the account has a rest for an hour
 * @param {{ fromAccount: boolean, tried: number }} state `tried`: new sessions for this video
 * @returns {boolean} whether the next try has a chance
 */
export function notePieceRefused({ fromAccount, tried }, now = Date.now()) {
  forgetSession()
  if (tried === 0) { return true }
  if (!fromAccount || tried > 1) { return false }
  accountRefusedUntil = now + HOUR
  return true
}

/**
 * @param {string} videoId
 * @param {number} signatureTimestamp
 * @param {string} [noAdsParams]
 * @returns {Promise<object | null>} null when the account does not get the video, or when nobody is signed in
 */
export async function loadWithAccount(videoId, signatureTimestamp, noAdsParams) {
  try {
    const ask = (params) => window.ftElectron.accountRequest('player', {
      videoId,
      contentCheckOk: true,
      racyCheckOk: true,
      playbackContext: { contentPlaybackContext: { html5Preference: 'HTML5_PREF_WANTS', signatureTimestamp } },
      params
    })
    const params = canSkipAds ? noAdsParams : undefined
    let answer = await ask(params)
    if (params && ['UNPLAYABLE', 'ERROR'].includes(answer.playabilityStatus.status)) {
      answer = await ask()
      if (answer.playabilityStatus.status === 'OK') { canSkipAds = false }
    }
    const { playabilityStatus: { status, reason }, streamingData } = answer
    if (status !== 'OK') { throw new Error(`${status} ${reason ?? ''}`) }

    if (answer.videoDetails?.isLive) {
      if (!streamingData?.hlsManifestUrl) { throw new Error('No list of the live stream') }
      return answer
    }
    // shortcut: only files with addresses of their own, teach the SABR loader YouTube's TV app when it gives no more addresses
    if (!streamingData?.adaptiveFormats?.some(hasAddress)) { throw new Error('No addresses') }
    delete streamingData.serverAbrStreamingUrl
    streamingData.adaptiveFormats = streamingData.adaptiveFormats.filter(hasAddress)
    return answer
  } catch (error) {
    console.warn('The account does not get the video', error)
    return null
  }
}

const hasAddress = ({ url, signatureCipher, cipher }) => !!(url || signatureCipher || cipher)

/**
 * Makes the addresses usable, once for everybody who reads them later
 * @param {{ formats?: object[], adaptive_formats: object[] }} streamingData
 * @param {import('youtubei.js').Player} player
 */
export async function unlockAddresses({ formats = [], adaptive_formats: adaptiveFormats }, player) {
  for (const format of [...formats, ...adaptiveFormats]) {
    format.url = format.freeTubeUrl = await format.decipher(player)
    format.signature_cipher = format.cipher = undefined
  }
}
