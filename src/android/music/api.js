/** The lists of YouTube Music. They are asked for signed out, and each answer is kept: the way back asks for nothing */

import i18n from '../../renderer/i18n/index'
import { createInnertube } from '../../renderer/helpers/api/local'
import { parseMusicPage, parseQueue } from './parse'

const KEPT_PAGES = 30
const KEPT_TIME = 3600_000

/** The kinds of the search, from the answer of YouTube Music. Without one everything is searched */
export const SEARCH_KINDS = {
  songs: 'EgWKAQIIAWoSEAMQBRAJEAQQChAQEBUQDhAR',
  albums: 'EgWKAQIYAWoSEAMQBRAJEAQQChAQEBUQDhAR',
  artists: 'EgWKAQIgAWoSEAMQBRAJEAQQChAQEBUQDhAR'
}

let session = null
/** @type {Map<string, { time: number, answer: Promise<object> }>} */
const pages = new Map()

async function ask(path, body) {
  session ??= createInnertube().catch(error => {
    session = null
    throw error
  })
  const innertube = await session
  innertube.session.context.client.hl = i18n.global.locale.value ?? i18n.global.locale
  const { data } = await innertube.actions.execute(path, { client: 'YTMUSIC', ...body })
  return data
}

/** @returns {Promise<import('./parse').MusicPage>} */
function askPage(path, body) {
  const key = JSON.stringify([path, body])
  const kept = pages.get(key)
  if (kept && Date.now() - kept.time < KEPT_TIME) { return kept.answer }

  const answer = ask(path, body).then(parseMusicPage)
  pages.delete(key)
  pages.set(key, { time: Date.now(), answer })
  answer.catch(() => pages.delete(key))
  if (pages.size > KEPT_PAGES) { pages.delete(pages.keys().next().value) }
  return answer
}

/** @param {string} browseId @param {string} [params] */
export const getMusicPage = (browseId, params) => askPage('/browse', { browseId, params })
/** @param {string} continuation */
export const getMorePage = (continuation) => askPage('/browse', { continuation })
/** @param {string} query @param {keyof typeof SEARCH_KINDS} [kind] */
export const searchMusic = (query, kind) => askPage('/search', { query, params: SEARCH_KINDS[kind] })
/** @param {string} continuation */
export const searchMore = (continuation) => askPage('/search', { continuation })

/** An endless list of similar songs @param {import('./parse').Mix} mix */
export const getMix = async (mix) => parseQueue(await ask('/next', { ...mix, isAudioOnly: true, enablePersistentPlaylistPanel: true }))
/** @param {string} videoId */
export const getSongMix = (videoId) => getMix({ videoId, playlistId: `RDAMVM${videoId}` })
/** @param {string} continuation */
export const getMoreSongs = async (continuation) => parseQueue(await ask('/next', { continuation, isAudioOnly: true, enablePersistentPlaylistPanel: true }))
