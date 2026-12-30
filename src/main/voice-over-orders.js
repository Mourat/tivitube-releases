/**
 * Translations that Yandex is making. They go on when the video is closed, and the app tells when they are ready.
 * This file has no Electron imports, so that the tests can use it.
 */

const MAX_TIME = 2 * 60 * 60 * 1000
const MAX_ERRORS = 5

/**
 * @typedef {object} Order
 * @property {string} videoId
 * @property {number} duration
 * @property {boolean} isLive live voices, not a live stream
 * @property {string} [from] language of the video, empty when Yandex finds it out itself
 * @property {string} to language of the voice
 * @property {Uint8Array} [audio] the sound of the video, for a translation that does not exist yet
 * @property {{ready: string, failed: string, waiting: string, title: string}} texts of the notification
 */

/**
 * @param {(order: Omit<Order, 'texts'>) => Promise<import('./voice-over-api').Translation>} translate
 * @param {{onWait: (waiting: Order[]) => void, onEnd: (order: Order, isReady: boolean) => void}} events
 * @param {(milliseconds: number) => Promise<void>} [sleep]
 */
export function createOrders(translate, events, sleep = (time) => new Promise(resolve => setTimeout(resolve, time))) {
  /** @type {Map<string, {order: Order, isDone: boolean, result: Promise<boolean>}>} */
  const orders = new Map()

  const isSame = (a, b) => a.isLive === b.isLive && a.from === b.from && a.to === b.to

  const tellWaiting = () => events.onWait([...orders.values()].filter(({ isDone }) => !isDone).map(({ order }) => order))

  /** @param {Order} order */
  async function wait({ audio, texts, ...video }) {
    const end = Date.now() + MAX_TIME
    // Without the sound there is nothing to repeat, so its errors end the order
    let answer = await translate({ ...video, audio })
    let errors = 0

    // The ordinary voice comes first, the order is for the live ones
    const isReady = () => answer?.url && (!video.isLive || answer.isLive || !answer.isLater)
    while (!isReady()) {
      if ((answer && !answer.isLater) || errors > MAX_ERRORS || Date.now() > end) { return false }

      await sleep(Math.max(15, Math.min(answer?.remaining ?? 0, 60)) * 1000)
      try {
        answer = await translate(video)
        errors = 0
      } catch (error) {
        console.error('Yandex did not answer about a translation', error)
        answer = null
        errors++
      }
    }
    return true
  }

  return {
    /**
     * @param {Order} order
     * @returns {Promise<boolean>} true when the translation is ready, false when there will be none
     */
    add(order) {
      const { videoId } = order
      const known = orders.get(videoId)
      if (known && !known.isDone && isSame(known.order, order)) { return known.result }

      const entry = { order: { ...order, audio: undefined }, isDone: false }
      entry.result = wait(order).catch(error => {
        console.error('Yandex did not take the order of a translation', error)
        return false
      }).then(isReady => {
        entry.isDone = true
        if (!isReady && orders.get(videoId) === entry) { orders.delete(videoId) }
        tellWaiting()
        events.onEnd(entry.order, isReady)
        return isReady
      })
      orders.set(videoId, entry)
      tellWaiting()
      return entry.result
    },

    /**
     * The voice that the person ordered for this video and did not hear yet
     * @param {string} videoId
     * @returns {{mode: 'yandex' | 'live', from?: string, to: string} | null}
     */
    getChoice(videoId) {
      const order = orders.get(videoId)?.order
      return order ? { mode: order.isLive ? 'live' : 'yandex', from: order.from, to: order.to } : null
    },

    /** The person hears it now */
    remove(videoId) {
      if (orders.get(videoId)?.isDone) { orders.delete(videoId) }
    }
  }
}
