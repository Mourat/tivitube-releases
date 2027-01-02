/** One track of a video, piece by piece and without a player: for the picture beside a song */

import { getLocalVideoInfo } from '../renderer/helpers/api/local'
import { getSabrData, hasAddresses, hasSabr } from '../renderer/helpers/player/sabr-start'
import { createMediaSegmentIndex } from '../renderer/helpers/player/SabrManifestParser'
import { createSabrSession, requestPiece } from '../renderer/helpers/player/SabrSchemePlugin'

/** @typedef {{ info: object, poToken?: string, clientInfo?: object, isFromAccount?: boolean }} Source as `getLocalVideoInfo()` gives it */

/** @param {string} id @param {boolean} [withAccount] @returns {Promise<Source>} */
export async function getSource(id, withAccount) {
  const source = await getLocalVideoInfo(id, withAccount, false)
  const { playability_status: playability, basic_info: basic } = source.info
  if (playability.status !== 'OK' || !(hasSabr(source.info) || hasAddresses(source.info))) { throw new Error(playability.reason ?? playability.status) }
  if (basic.is_live) { throw new Error('A live stream has no end') }
  return source
}

/**
 * What a player needs first, and where the pieces are
 * @param {object} format
 * @param {string} id of the format
 * @param {'audio' | 'video'} type
 * @param {number} duration in seconds
 * @param {ReturnType<typeof getRequest>} request
 */
export async function readTrack(format, id, type, duration, request) {
  const stream = { type, originalId: id, mimeType: format.mimeType.split(';', 1)[0] }
  let init
  const engine = {
    request: (_type, { uris: [uri] }) => ({
      promise: request(uri, 0, format.indexRange.end).then((data) => {
        init = data.slice(Number(format.initRange.start), Number(format.initRange.end) + 1)
        return { data }
      })
    })
  }
  const index = await createMediaSegmentIndex(format, stream, { getDuration: () => duration }, engine)
  return { type: stream.mimeType, format, pieces: Array.from({ length: index.getNumReferences() }, (_, n) => index.get(n)), init }
}

/**
 * Single pieces, outside of any player
 * @param {Source} source
 * @param {[string, string]} ids of the formats, sound and picture
 * @returns {(uri: string, start: number, end: number) => Promise<ArrayBuffer | Uint8Array>}
 */
export function getRequest({ info, poToken, clientInfo }, ids) {
  if (hasSabr(info)) {
    const session = createSabrSession(getSabrData(info, poToken, clientInfo))
    return async (uri) => (await requestPiece(session, uri, ids)).data
  }
  // Else the formats have addresses of their own
  const addresses = new Map(info.streaming_data.adaptive_formats.map(format => [String(format.itag), format.url]))
  return async (uri, start, end) => {
    const address = addresses.get(new URL(uri).searchParams.get('formatId').split('-', 1)[0])
    const response = await fetch(address, { headers: { Range: `bytes=${start}-${end}` } })
    if (!response.ok) { throw new Error(`Answer ${response.status}`) }
    return response.arrayBuffer()
  }
}
