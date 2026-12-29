import store from '../../store/index'
import { getTvPage, getTvRecommendations, TV_PAGES } from './account'

const WATCHED_VIDEOS = 4

/**
 * YouTube has no Home without an account, so it is made of videos similar to the last ones
 * that were watched here, mixed with those of the topics.
 */
export async function getSignedOutHome() {
  const watched = store.getters.getHistoryCacheSorted.filter(({ isLive }) => !isLive).slice(0, WATCHED_VIDEOS)
  const topics = [TV_PAGES.GAMING, TV_PAGES.SPORTS, TV_PAGES.MUSIC]

  const lists = (await Promise.allSettled([
    ...watched.map(({ videoId }) => getTvRecommendations(videoId)),
    ...topics.map(async topic => (await getTvPage(topic)).videos)
  ])).map(({ value, reason }) => {
    if (reason) { console.error(reason) }
    return value ?? []
  })

  if (lists.every(list => list.length === 0)) { throw new Error('No videos for Home') }

  const watchedIds = new Set(watched.map(({ videoId }) => videoId))
  return {
    videos: interleave(lists).filter(({ videoId }) => !watchedIds.has(videoId)),
    playlists: [],
    channels: [],
    continuation: null
  }
}

/**
 * The first of every list, then the second of every list and so on
 * @template T
 * @param {T[][]} lists
 */
function interleave(lists) {
  return Array.from({ length: Math.max(...lists.map(list => list.length)) }, (_, index) => {
    return lists.filter(list => index < list.length).map(list => list[index])
  }).flat()
}
