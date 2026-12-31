/** The user's playlists of music, kept so that they are there at once with the next start */

import { reactive } from 'vue'

/** @typedef {{ id: string, title: string, songs: import('./parse').Song[] }} Playlist */

const NAME = 'music-playlists'

function read() {
  try { return JSON.parse(localStorage.getItem(NAME)) } catch { return null }
}

/** @type {{ playlists: Record<string, Playlist>, songs: Record<string, import('./parse').Song> }} */
export const kept = reactive({ playlists: {}, songs: {}, ...read() })

export function keepList() {
  const { playlists, songs } = kept
  localStorage.setItem(NAME, JSON.stringify({ playlists, songs }))
}

/** A song that is in no playlist any more is forgotten */
export function updateSongs() {
  const used = new Set(Object.values(kept.playlists).flatMap(({ songs }) => songs.map(({ videoId }) => videoId)))
  Object.keys(kept.songs).filter(id => !used.has(id)).forEach(id => { delete kept.songs[id] })
  keepList()
}
