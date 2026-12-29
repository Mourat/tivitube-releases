/** The search by voice. Android listens (Voice.kt), and the page shows the words as they come */

import { ref } from 'vue'

import { ask, listen, send } from '../android/bridge'

/** Not every TV has a service that understands speech */
export const hasVoice = ref(false)
export const isListening = ref(false)
let onWords = () => {}

ask('hasVoice').then(value => { hasVoice.value = value })
listen('words', words => onWords(words))

/**
 * @param {(words: string) => void} show the words so far
 * @returns {Promise<string>} the words, '' when it was stopped
 * @throws {Error} 'permission', 'silence' or the number of Android's error
 */
export async function listenToVoice(show) {
  onWords = show
  isListening.value = true
  try {
    return await ask('hearVoice') ?? ''
  } finally {
    isListening.value = false
    onWords = () => {}
  }
}

export function stopVoice() {
  if (isListening.value) { send('stopVoice') }
}
