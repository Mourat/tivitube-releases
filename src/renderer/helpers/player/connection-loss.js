// As in shaka.util.Error, written out so that the tests need no browser
const NETWORK = 1
const BAD_HTTP_STATUS = 1001
const HTTP_ERROR = 1002
const TIMEOUT = 1003

/** So long the player waits for the connection with nothing left to play */
export const PATIENCE = 60_000

const reasonOf = ({ data }) => String(data[1]?.message ?? data[1])

/** Nothing came back, unlike an answer that is of no use */
export const isConnectionLost = (error) => error.category === NETWORK && error.code === HTTP_ERROR &&
  !/^(Invalid PO token|SABR Error|Empty response|Incomplete segment)/.test(reasonOf(error))

/** YouTube has given the address of this piece, and refuses the piece */
export const isForbidden = (error) => error?.code === BAD_HTTP_STATUS && error.data[1] === 403

/** Whether YouTube answers at all. The answer is empty */
export const isNetworkThere = () => fetch('https://www.youtube.com/generate_204', { mode: 'no-cors', cache: 'no-store' }).then(() => true, () => false)

/**
 * @param {number} seconds before the first question, the next ones come each 5 seconds
 * @param {() => boolean} isOver nobody waits any more
 */
export async function networkIsBack(seconds, isOver) {
  do {
    await new Promise(resolve => setTimeout(resolve, seconds * 1000))
    seconds = 5
  } while (!isOver() && !await isNetworkThere())
}

/**
 * shaka gives up a video, unlike a live stream, at the first piece that fails twice within about
 * a second. A short break of the connection, as when a VPN connects again, must not end the full quality.
 * @param {{ category: number, code: number, data: any[] }} error
 * @param {number} tries that failed since the last loaded piece
 * @param {number} failingFor milliseconds that the picture has stood still
 * @returns {number | null} seconds until the next try, `null`: trying again does not help
 */
export function secondsToRetry(error, tries, failingFor) {
  if (error.category !== NETWORK || failingFor > PATIENCE) { return null }

  const reason = reasonOf(error)
  if (error.code === HTTP_ERROR) {
    // The session itself is refused, only a new one helps
    if (/^(Invalid PO token|SABR Error)/.test(reason)) { return null }
    if (/^(Empty response|Incomplete segment)/.test(reason) && tries >= 3) { return null }
  } else if (tries >= 3 || !(error.code === TIMEOUT || (error.code === BAD_HTTP_STATUS && error.data[1] >= 500))) {
    return null
  }

  return Math.min(2 ** tries, 8)
}

/**
 * Keeps the last 20 failures in `localStorage.playFailures`, to find their causes later
 * @param {{ video: string, time: number, code?: number, reason?: string, then: string }} failure
 */
export function noteFailure(failure) {
  try {
    const list = JSON.parse(localStorage.getItem('playFailures')) ?? []
    list.push({ at: new Date().toISOString(), ...failure })
    localStorage.setItem('playFailures', JSON.stringify(list.slice(-20)))
  } catch { /* only a note */ }
}
