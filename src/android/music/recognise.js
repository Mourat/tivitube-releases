/** Finds out which song plays around. Shazam gets only the fingerprint, the sound itself stays on the phone */

import { ask, send } from '../bridge'
import { session } from '../electron'
import { encodePeaks, findPeaks, RATE } from './fingerprint'
import { music, togglePlay } from './player'

/** In seconds. Clear music needs one part, and each question has the sound from the beginning */
const PART = 4
const PARTS = 3

export class NoMicrophone extends Error {}

export const stopListening = () => send('listenEnd')

/** @param {string} text */
const toSamples = (text) => new Int16Array(Uint8Array.from(atob(text), character => character.charCodeAt(0)).buffer)

/**
 * @param {Int16Array} samples
 * @returns {Promise<{ title: string, artist: string } | null>}
 */
async function askShazam(samples) {
  const peaks = findPeaks(samples)
  if (peaks.every(({ length }) => length === 0)) { return null }

  const timestamp = Date.now()
  const uri = `data:audio/vnd.shazam.sig;base64,${btoa(String.fromCharCode(...encodePeaks(peaks, samples.length)))}`
  const query = 'sync=true&webv3=true&sampling=true&connected=&shazamapiversion=v3&sharehub=true&video=v3'
  const answer = await session.defaultSession.fetch(
    `https://amp.shazam.com/discovery/v5/en/US/android/-/tag/${crypto.randomUUID().toUpperCase()}/${crypto.randomUUID()}?${query}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Language': 'en_US', 'User-Agent': 'Dalvik/2.1.0 (Linux; U; Android 14)' },
      // The place and the zone are the same for everybody
      body: JSON.stringify({
        geolocation: { altitude: 0, latitude: 0, longitude: 0 },
        signature: { samplems: Math.round(samples.length / RATE * 1000), timestamp, uri },
        timestamp,
        timezone: 'Europe/Paris'
      })
    }
  )
  if (!answer.ok) { throw new Error(`Shazam: ${answer.status}`) }
  const { track } = await answer.json()
  return track ? { title: track.title, artist: track.subtitle } : null
}

/**
 * @param {AbortSignal} signal
 * @returns {Promise<{ title: string, artist: string } | null>} null when nobody knows the song
 */
export async function recogniseSong(signal) {
  // Else it hears this app
  if (music.isPlaying) { togglePlay() }
  if (!await ask('listen')) { throw new NoMicrophone() }
  // Closed while Android asked for the permission
  if (signal.aborted) {
    stopListening()
    return null
  }

  try {
    let samples = new Int16Array(0)
    for (let part = 0; part < PARTS && !signal.aborted; part++) {
      const more = toSamples(await ask('heard', { seconds: PART }))
      const all = new Int16Array(samples.length + more.length)
      all.set(samples)
      all.set(more, samples.length)
      samples = all
      if (signal.aborted) { break }
      const song = await askShazam(samples)
      if (song) { return song }
    }
    return null
  } finally {
    // After an abort another search may have begun
    if (!signal.aborted) { stopListening() }
  }
}
