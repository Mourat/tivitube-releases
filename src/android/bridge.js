/**
 * Messages between the page and the Android part of the app (MainActivity.kt).
 * `tivitubeAndroid` is there only for the page itself, not for the frame that runs YouTube's script.
 */

const native = window.tivitubeAndroid
/** @type {Map<number, {resolve: (result: any) => void, reject: (error: Error) => void}>} */
const waiting = new Map()
/** @type {Record<string, ((data: any) => void)[]>} */
const listeners = {}
let lastId = 0

native.onmessage = ({ data }) => {
  const { id, event, data: eventData, result, error } = JSON.parse(data)
  if (event) {
    listeners[event]?.forEach(listener => listener(eventData))
    return
  }

  const { resolve, reject } = waiting.get(id)
  waiting.delete(id)
  if (error === undefined) { resolve(result) } else { reject(new Error(error)) }
}

/**
 * @param {string} name
 * @param {object} [parameters]
 */
export function send(name, parameters) {
  native.postMessage(JSON.stringify({ name, ...parameters }))
}

/**
 * @param {string} name
 * @param {object} [parameters]
 * @returns {Promise<any>}
 */
export function ask(name, parameters) {
  return new Promise((resolve, reject) => {
    const id = ++lastId
    waiting.set(id, { resolve, reject })
    send(name, { id, ...parameters })
  })
}

/**
 * @param {'insets' | 'menu' | 'theme' | 'address' | 'pip' | 'media' | 'shown' | 'tvs' | 'castTvs' | 'cast' | 'piece' | 'network' | 'film'} event
 * @param {(data: any) => void} listener
 */
export function listen(event, listener) {
  (listeners[event] ??= []).push(listener)
}

/** Messages are only text @param {(ArrayBuffer | Uint8Array)[]} parts @returns {Promise<string>} */
export const toBase64 = (parts) => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(',') + 1))
  reader.onerror = () => reject(reader.error)
  reader.readAsDataURL(new Blob(parts))
})
