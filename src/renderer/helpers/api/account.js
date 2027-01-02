import i18n from '../../i18n/index'
import { calculatePublishedDate } from '../utils'
import { isMusicTitle } from '../../../android/music/mark'
import { accountRequest } from './content-language'
import { changeLikeStatus, readLikeStatus } from './like-status'
import { findAll, parseAddToPlaylist, parseFeedbackTokens, parseChannelHeader, parseLikeStatus, parseNotInterested, parsePlaylistInfo, parseTvPage, parseTvRows, parseTvSearch } from './tv-parser'
import { toWatchPage } from './tv-watch'

/** The pages of YouTube's TV app. Those above the line need an account. */
export const TV_PAGES = {
  HOME: 'default',
  SUBSCRIPTIONS: 'FEsubscriptions',
  HISTORY: 'FEhistory',
  PLAYLISTS: 'FEplaylist_aggregation',
  WATCH_LATER: 'VLWL',
  LIKED: 'VLLL',
  // ---
  MUSIC: 'FEtopics_music',
  GAMING: 'FEtopics_gaming',
  SPORTS: 'FEtopics_sports',
  LIVE: 'FEtopics_live',
  NEWS: 'FEtopics_news'
}

/**
 * @param {string} browseId one of TV_PAGES or "VL" and the id of a playlist
 * @param {string | null} [continuation]
 */
export async function getTvPage(browseId, continuation = null) {
  return convert(await accountRequest('browse', continuation ? { continuation } : { browseId }))
}

/**
 * The page as rows, for a TV
 * @param {string} browseId as in getTvPage(), or the id of a channel
 * @param {string | null} [continuation] of the page or of one row
 */
export async function getTvRows(browseId, continuation = null) {
  const data = await accountRequest('browse', continuation ? { continuation } : { browseId })
  keepFeedbackTokens(data)
  const page = parseTvRows(data)
  page.rows.forEach(({ items }) => items.forEach(addDate))
  return browseId.startsWith('UC') ? { ...page, channel: parseChannelHeader(data) } : page
}

/** The playlists that every account has and nobody else can see */
export const PRIVATE_PLAYLISTS = { WL: 'Watch later', LL: 'Liked videos' }

/**
 * The first page of a playlist as the account sees it, getTvPage() gives the next ones
 * @param {string} playlistId
 */
export async function getAccountPlaylist(playlistId) {
  const data = await accountRequest('browse', { browseId: `VL${playlistId}` })
  const page = convert(data)
  const info = parsePlaylistInfo(data)
  if (!info.title && page.videos.length === 0) { throw new Error('The account has no such playlist') }

  // eslint-disable-next-line @intlify/vue-i18n/no-dynamic-keys
  const title = PRIVATE_PLAYLISTS[playlistId] ? i18n.global.t(`App.${PRIVATE_PLAYLISTS[playlistId]}`) : info.title
  return { ...page, ...info, title }
}

/** The store learns it a moment after the start, a restored video is faster */
export const isSignedIn = async () => (await window.ftElectron.getAccount()).signedIn

/**
 * Everything that stands beside a video, in one request
 * @param {string} videoId
 */
export async function getWatchPage(videoId) {
  const data = await accountRequest('next', { videoId })
  const page = toWatchPage(data)
  if (!page) { throw new Error('YouTube tells nothing about the video') }

  const recommendedVideos = convert(data).videos.filter(video => !video.isShort && video.videoId !== videoId)
  return { ...page, recommendedVideos, likeStatus: parseLikeStatus(data) }
}

/** @param {string} query */
export const search = async (query) => convertSearch(await accountRequest('search', { query }))

/** @param {string} continuation */
export const searchMore = async (continuation) => convertSearch(await accountRequest('search', { continuation }))

function convertSearch(data) {
  const { results, continuation } = parseTvSearch(data)
  results.forEach(addDate)
  return { results, continuationData: results.length > 0 ? continuation : null }
}

/** @param {string} videoId */
export async function getTvRecommendations(videoId) {
  return convert(await accountRequest('next', { videoId })).videos
}

/** @param {string} videoId */
function askAboutShort(videoId) {
  return accountRequest('reel/reel_item_watch', { disablePlayerResponse: true, params: 'CA8%3D', playerRequest: { videoId } })
}

/**
 * @param {string} videoId
 * @param {boolean} isShort
 */
export async function getLikeStatus(videoId, isShort) {
  return readLikeStatus(videoId, async () => {
    // The answer for long videos does not tell it for a short
    return (isShort && parseLikeStatus(await askAboutShort(videoId))) || parseLikeStatus(await accountRequest('next', { videoId }))
  })
}

/** The videos of the pages so far, by id: with these YouTube takes "Not interested" and "Don't recommend channel" for the account */
const feedbackTokens = new Map()

const keepFeedbackTokens = (data) => parseFeedbackTokens(data).forEach(tokens => feedbackTokens.set(tokens.videoId, tokens))

const addDate = (item) => {
  if (item.type === 'video') { item.published = calculatePublishedDate(item.publishedText, item.liveNow, item.isUpcoming) }
}

function convert(data) {
  keepFeedbackTokens(data)
  const page = parseTvPage(data)

  page.videos.forEach(addDate)
  page.playlists.forEach(playlist => { playlist.dataSource = 'local' })
  // They have their place in the music
  page.playlists = page.playlists.filter(({ title }) => !isMusicTitle(title))

  return page
}

/**
 * @param {string} videoId
 * @param {'LIKE' | 'DISLIKE' | 'INDIFFERENT'} to
 */
export async function setLikeStatus(videoId, to) {
  // YouTube takes back a dislike with the same request as a like
  const action = { LIKE: 'like', DISLIKE: 'dislike', INDIFFERENT: 'removelike' }[to]
  await changeLikeStatus(videoId, to, () => accountRequest(`like/${action}`, { target: { videoId } }))
}

/** @param {string | null} continuation */
export async function getAccountShorts(continuation) {
  // "CA8=" asks for a new feed that does not start from a certain short
  return await accountRequest('reel/reel_watch_sequence', continuation ? { continuation } : { sequenceParams: 'CA8%3D' })
}

/** @param {string} videoId of a video in the lists. Every short can be marked */
export function canMarkNotInterested(videoId) { return Boolean(feedbackTokens.get(videoId)?.notInterested) }

/** @param {string} videoId */
export async function markNotInterested(videoId) {
  const token = feedbackTokens.get(videoId)?.notInterested ?? parseNotInterested(await askAboutShort(videoId))
  if (!token) { throw new Error('The menu of the short has no "Not interested"') }
  await sendFeedback(token)
}

/** @param {string} videoId of a short */
export function canBlockChannel(videoId) { return Boolean(feedbackTokens.get(videoId)?.channel) }

/**
 * YouTube cannot take it back for a single channel
 * @param {string} videoId of a short
 */
export async function blockChannel(videoId) { await sendFeedback(feedbackTokens.get(videoId).channel) }

/** @param {string} token */
async function sendFeedback(token) {
  const { feedbackResponses } = await accountRequest('feedback', { feedbackTokens: [token] })
  if (feedbackResponses?.[0]?.isProcessed === false) { throw new Error('YouTube did not take the feedback') }
}

/**
 * @param {string} channelId
 * @param {boolean} subscribed
 */
export async function setSubscribed(channelId, subscribed) {
  await accountRequest(`subscription/${subscribed ? 'subscribe' : 'unsubscribe'}`, {
    channelIds: [channelId],
    params: ''
  })
}

/**
 * @param {string} playlistId WL for "Watch later"
 * @param {string} videoId
 * @param {boolean} added
 */
export async function setInPlaylist(playlistId, videoId, added) {
  await accountRequest('browse/edit_playlist', {
    playlistId,
    actions: [added
      ? { action: 'ACTION_ADD_VIDEO', addedVideoId: videoId }
      : { action: 'ACTION_REMOVE_VIDEO_BY_VIDEO_ID', removedVideoId: videoId }]
  })
}

/**
 * The playlists of the account, with a mark on those that have the video
 * @param {string} videoId
 * @returns {Promise<{playlistId: string, title: string, added: boolean}[]>}
 */
export async function getPlaylistsForVideo(videoId) {
  const playlists = await askPlaylists(videoId)
  return playlists.filter(({ title }) => !isMusicTitle(title))
}

const askPlaylists = async (videoId) => parseAddToPlaylist(await accountRequest('playlist/get_add_to_playlist', { videoIds: [videoId] }))

/** The same for the playlists of music @param {string} videoId */
export const getMusicPlaylists = async (videoId) => (await askPlaylists(videoId)).filter(({ title }) => isMusicTitle(title))

/**
 * Nobody else sees the new playlist
 * @param {string} title
 * @param {string[]} videoIds
 * @returns {Promise<string>} its id
 */
export async function createPlaylist(title, videoIds) {
  const [id] = findAll(await accountRequest('playlist/create', { title, privacyStatus: 'PRIVATE', ...videoIds.length > 0 && { videoIds } }), 'playlistId')
  if (!id) { throw new Error('YouTube did not name the new playlist') }
  return id
}
