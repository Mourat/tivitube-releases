/**
 * Android asks each decoder what it can do, which takes 2 to 3 seconds for a new kind of video, and the player waits for it.
 * The answers do not change, so they are kept for the next start of the app too.
 */

const STORE = 'decoders'
const real = navigator.mediaCapabilities.decodingInfo.bind(navigator.mediaCapabilities)

/** A new WebView can have other decoders */
let known = { version: navigator.userAgent, answers: {} }
try {
  const saved = JSON.parse(localStorage.getItem(STORE))
  if (saved?.version === known.version) { known = saved }
} catch {}

/** @param {MediaDecodingConfiguration} config */
MediaCapabilities.prototype.decodingInfo = async (config) => {
  // Protected videos do not play here, and their answers hold more than these three
  if (config.keySystemConfiguration) { return await real(config) }

  // The bitrate differs in every video and says little about the decoder
  const key = JSON.stringify(config, (name, value) => name === 'bitrate' ? undefined : value)
  if (!known.answers[key]) {
    const { supported, smooth, powerEfficient } = await real(config)
    known.answers[key] = { supported, smooth, powerEfficient }
    localStorage.setItem(STORE, JSON.stringify(known))
  }
  return known.answers[key]
}
