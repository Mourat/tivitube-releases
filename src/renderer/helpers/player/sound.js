/** Quiet videos become louder by at most this many dB, more would lift their noise */
const MAX_BOOST = 10

/**
 * @typedef {{ source: MediaElementAudioSourceNode, gain: GainNode, listeners: AbortController, loudness: number, voiceOver: number }} Sound
 */

/**
 * The sound of a video goes through a gain. The volume of the element stays the user's own, as the player shows and saves it.
 * A video can be connected only once, so its nodes live as long as the player.
 * @type {WeakMap<HTMLVideoElement, Sound>}
 */
const sounds = new WeakMap()
/** @type {AudioContext | null} */
let audioContext = null
/** @type {DynamicsCompressorNode | null} */
let limiter = null

/**
 * The gain that brings a video to the common level of YouTube
 * @param {number | undefined} loudness how many dB the video is above that level
 */
export function loudnessGain(loudness) {
  return Number.isFinite(loudness) ? 10 ** (Math.min(-loudness, MAX_BOOST) / 20) : 1
}

/** @param {HTMLVideoElement} video */
function connect(video) {
  if (!audioContext) {
    audioContext = new AudioContext()
    // Only the peaks that a boost lifts too high
    limiter = new DynamicsCompressorNode(audioContext, { threshold: -2, knee: 0, ratio: 20, attack: 0.003, release: 0.25 })
    limiter.connect(audioContext.destination)
  }

  const source = audioContext.createMediaElementSource(video)
  const gain = audioContext.createGain()
  source.connect(gain).connect(limiter)

  // A context that runs keeps the sound card busy
  const listeners = new AbortController()
  video.addEventListener('play', () => audioContext.resume(), { signal: listeners.signal })
  video.addEventListener('pause', () => audioContext.suspend(), { signal: listeners.signal })
  if (video.paused) { audioContext.suspend() } else { audioContext.resume() }

  const sound = { source, gain, listeners, loudness: 1, voiceOver: 1 }
  sounds.set(video, sound)
  return sound
}

/**
 * @param {HTMLVideoElement} video
 * @param {'loudness' | 'voiceOver'} part
 * @param {number} value
 */
export function setGain(video, part, value) {
  if (value === 1 && !sounds.has(video)) { return }

  const sound = sounds.get(video) ?? connect(video)
  sound[part] = value
  sound.gain.gain.value = sound.loudness * sound.voiceOver
}

/** @param {HTMLVideoElement} video */
export function releaseSound(video) {
  const sound = sounds.get(video)
  if (!sound) { return }

  sound.listeners.abort()
  sound.source.disconnect()
  sound.gain.disconnect()
  sounds.delete(video)
  audioContext.suspend()
}
