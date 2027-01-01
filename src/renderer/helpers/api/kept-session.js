const LIFETIME = 60 * 60 * 1000

let kept = null
let until = 0

/**
 * What a page of YouTube has told once, as in a browser with an open tab. The next videos then need a single request
 * instead of a page, a new proof of the browser and a request
 * @param {{ ytConfig: object, playerId: string | undefined }} session
 */
export function keepSession(session, now = Date.now()) {
  kept = session
  until = now + LIFETIME
}

export const getKeptSession = (now = Date.now()) => now < until ? kept : null

/** YouTube doubts some of the sessions from their first video on, and stops their later videos. A new one mostly helps */
export function forgetSession() {
  kept = null
}

/**
 * YouTube takes the app for a robot. Private videos and those for adults have the same status
 * @param {{ status: string, reason?: string }} playability
 */
export const isRefused = ({ status, reason }) => status === 'LOGIN_REQUIRED' && !/your age|inappropriate|private/i.test(reason)

/**
 * A refusal mostly belongs to the session, for example after many videos in a short time: with a new page YouTube gives the video.
 * Asks once more, never oftener, because the address itself may be blocked
 * @template {{ isFromAccount?: boolean, info: { playability_status: { status: string, reason?: string } } }} Video
 * @param {(session: object | null, withAccount: boolean) => Promise<Video>} request without a session it loads a page and keeps
 *   the new session. `withAccount`: a refusal may be asked again with the account
 * @returns {Promise<Video>}
 */
export async function askWithSession(request) {
  const session = getKeptSession()
  if (session) {
    try {
      // A new session did not help the last time either, so it is not tried for each video
      const video = await request(session, !!session.needsAccount)
      if (!isRefused(video.info.playability_status)) { return video }
    } catch (error) {
      console.warn('The kept session does not work any more', error)
    }
    // Another video may have brought a new one meanwhile
    if (kept === session) { forgetSession() }
  }

  const next = getKeptSession()
  const video = await request(next, true)
  if (video.isFromAccount && kept) { kept.needsAccount = true }
  if (isRefused(video.info.playability_status) && (!next || kept === next)) { forgetSession() }
  return video
}
