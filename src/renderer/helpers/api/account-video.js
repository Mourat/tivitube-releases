/**
 * Asks for a refused video once more, now with the account
 * @param {string} videoId
 * @param {number} signatureTimestamp
 * @returns {Promise<object | null>} null when YouTube does not give it to the account either, or when nobody is signed in
 */
export async function loadWithAccount(videoId, signatureTimestamp) {
  try {
    const answer = await window.ftElectron.accountRequest('player', {
      videoId,
      contentCheckOk: true,
      racyCheckOk: true,
      playbackContext: { contentPlaybackContext: { html5Preference: 'HTML5_PREF_WANTS', signatureTimestamp } }
    })
    const { playabilityStatus: { status, reason }, streamingData } = answer
    if (status !== 'OK') { throw new Error(`${status} ${reason ?? ''}`) }

    // shortcut: only files with addresses of their own, teach the SABR loader YouTube's TV app when it gives no more addresses
    if (streamingData?.adaptiveFormats?.some(hasAddress)) {
      delete streamingData.serverAbrStreamingUrl
      streamingData.adaptiveFormats = streamingData.adaptiveFormats.filter(hasAddress)
    } else if (!answer.videoDetails?.isLive) {
      throw new Error('No addresses')
    }
    return answer
  } catch (error) {
    console.warn('The account did not get the video either', error)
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
