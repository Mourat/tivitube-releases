/** The user's own playlists of music. They live in the account, and a mark in the name tells them from the playlists of videos */

import i18n from '../../renderer/i18n/index'
import { showToast } from '../../renderer/helpers/utils'
import { createPlaylist, getAccountPlaylist, getMusicPlaylists, getTvPage, setInPlaylist } from '../../renderer/helpers/api/account'
import { keepList, kept, updateSongs } from './kept'
import { withMark, withoutMark } from './mark'

/** 15 songs each */
const MOST_PAGES = 100

const { t } = i18n.global

/** Any video will do: the answer names all playlists at once, and the page of the playlists comes in many parts */
const ANY_VIDEO = 'jNQXAC9IVRw'

/** @param {string} [videoId] @returns {Promise<Set<string>>} the playlists that have this song */
export async function loadPlaylists(videoId = ANY_VIDEO) {
  const known = await getMusicPlaylists(videoId)
  for (const { playlistId: id, title } of known) {
    const playlist = kept.playlists[id] ??= newPlaylist(id)
    playlist.title = withoutMark(title)
  }
  Object.keys(kept.playlists).filter(id => !known.some(({ playlistId }) => playlistId === id)).forEach(id => { delete kept.playlists[id] })
  keepList()
  return new Set(known.filter(({ added }) => added).map(({ playlistId }) => playlistId))
}

let isListKnown = false
/** Once in each start of the app */
export async function loadPlaylistsOnce() {
  if (isListKnown) { return }
  isListKnown = true
  try {
    await loadPlaylists()
    await loadNewPlaylists()
  } catch (error) {
    isListKnown = false
    console.error('The playlists of music did not come', error)
  }
}

/** Those that were made on another device: without their songs they have no cover. One after another */
async function loadNewPlaylists() {
  for (const { id, songs } of Object.values(kept.playlists)) {
    if (songs.length > 0) { continue }
    try { await loadPlaylist(id) } catch (error) { console.warn('The new playlist did not come', id, error) }
  }
}

const newPlaylist = (id) => ({ id, title: '', songs: [] })

function songOf(video) {
  const artist = video.author.replace(/ - Topic$/, '')
  return kept.songs[video.videoId] ?? {
    type: 'song',
    videoId: video.videoId,
    title: video.title,
    artist,
    subtitle: artist,
    number: '',
    duration: durationText(video.lengthSeconds),
    picture: `https://i.ytimg.com/vi/${video.videoId}/mqdefault.jpg`
  }
}

/** @param {number | string} seconds */
function durationText(seconds) {
  if (!seconds) { return '' }
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
}

/** Asks for all songs of the list, nothing changes when one of the answers is missing @param {string} id */
export async function loadPlaylist(id) {
  let page = await getAccountPlaylist(id)
  const videos = [...page.videos]
  for (let count = 1; page.continuation && count < MOST_PAGES; count++) {
    page = await getTvPage(`VL${id}`, page.continuation)
    if (page.videos.length === 0) { break }
    videos.push(...page.videos)
  }
  const playlist = kept.playlists[id] ??= newPlaylist(id)
  playlist.songs = videos.map(songOf)
  playlist.title ||= withoutMark(page.title ?? '')
  updateSongs()
}

/** @param {import('./kept').Playlist} playlist */
export const songsOf = (playlist) => playlist.songs.map(song => ({ ...song, playlistId: playlist.id }))

/** @param {string} id @param {import('./parse').Song} song @param {boolean} added */
export async function changePlaylist(id, song, added) {
  const playlist = kept.playlists[id]
  try {
    await setInPlaylist(id, song.videoId, added)
  } catch (error) {
    console.error(error)
    showToast(t('App.Account error'))
    return false
  }
  if (added) {
    keepSong(song)
    playlist.songs.push(kept.songs[song.videoId])
  } else {
    playlist.songs = playlist.songs.filter(({ videoId }) => videoId !== song.videoId)
  }
  updateSongs()
  showToast(added ? t('App.Added') : t('App.Removed'))
  return true
}

function keepSong({ type, videoId, title, artist, duration, picture, artistId, albumId }) {
  kept.songs[videoId] = { type, videoId, title, artist, subtitle: artist, duration, picture, artistId, albumId, number: '' }
}

/** @param {string} name @param {import('./parse').Song} [song] the first one */
export async function newMusicPlaylist(name, song) {
  try {
    const id = await createPlaylist(withMark(name), song ? [song.videoId] : [])
    if (song) { keepSong(song) }
    kept.playlists[id] = { ...newPlaylist(id), title: name.trim(), songs: song ? [kept.songs[song.videoId]] : [] }
    keepList()
    showToast(t('App.Playlist created'))
    return id
  } catch (error) {
    console.error(error)
    // The number of the refusal: the installed app keeps no journal
    showToast([t('App.Account error'), error.message.match(/answered (\d+)/)?.[1]].filter(Boolean).join(': '))
    return null
  }
}
