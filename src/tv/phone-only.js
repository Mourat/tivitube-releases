/** Stands in for the parts of src/android that a TV has no use for: casting and saved files. Only the playlists of music are kept here */

import { reactive } from 'vue'

export default {}

export const cast = reactive({ tv: null })
export const getSaved = () => undefined
export const addressOf = () => undefined
export const manifestOf = () => undefined

const PLAYLISTS = 'music-playlists'

function readKept() {
  try { return JSON.parse(localStorage.getItem(PLAYLISTS)) } catch { return null }
}

export const offline = reactive({ playlists: {}, songs: {}, network: { online: true }, ...readKept() })

/** So that the songs are there at once with the next start */
export function keepList() {
  const { playlists, songs } = offline
  localStorage.setItem(PLAYLISTS, JSON.stringify({ playlists, songs }))
}

/** A song that is in no playlist any more is forgotten */
export function updateSongs() {
  const used = new Set(Object.values(offline.playlists).flatMap(({ songs }) => songs.map(({ videoId }) => videoId)))
  Object.keys(offline.songs).filter(id => !used.has(id)).forEach(id => { delete offline.songs[id] })
  keepList()
}
