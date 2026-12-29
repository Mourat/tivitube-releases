import { reactive } from 'vue'

/** Each one is a full request for a video, and after many of them YouTube blocks the address */
const LIMIT = 3

/** After this time the addresses of a video can be too old */
const LIFETIME = 60 * 60 * 1000

/**
 * Videos that the user holds the pointer on: they wait in the background as long as YouTube wants, and start at once when they are opened
 * @type {Map<string, { isReady: boolean, video: Promise<object> }>}
 */
export const preparedVideos = reactive(new Map())

/**
 * @param {string} id
 * @param {(id: string) => Promise<{ video: object, start: Promise<void> }>} load
 * @returns {Promise<void>} is rejected when YouTube does not give the video
 */
export async function prepareVideo(id, load) {
  if (preparedVideos.has(id)) { return }
  if (preparedVideos.size >= LIMIT) { preparedVideos.delete(preparedVideos.keys().next().value) }

  const loading = load(id)
  const video = loading.then(({ video }) => video)
  preparedVideos.set(id, { isReady: false, video })
  // The map gives back a copy that Vue watches. A video opened, or pushed out, meanwhile is another one or none
  const entry = preparedVideos.get(id)
  const forget = () => { if (preparedVideos.get(id) === entry) { preparedVideos.delete(id) } }

  try {
    const { status, reason } = (await video).info.playability_status
    // Kept, a refusal would still be shown when the block is gone
    if (status !== 'OK') { throw new Error(reason || status) }
    await (await loading).start
  } catch (error) {
    forget()
    throw error
  }

  entry.isReady = true
  setTimeout(forget, LIFETIME)
}

/**
 * @param {string} id
 * @returns {Promise<object> | undefined}
 */
export function takePreparedVideo(id) {
  const video = preparedVideos.get(id)?.video
  preparedVideos.delete(id)
  return video
}
