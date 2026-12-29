import { ref, shallowRef } from 'vue'

/** @param {{ browseId: string, params?: string }} page */
export const pageAddress = ({ browseId, params }) => ({ path: `/music/page/${browseId}`, query: params ? { params } : {} })

/** The menu of a song is open, see SongMenu.vue @type {import('vue').ShallowRef<import('./parse').Song | null>} */
export const songOfMenu = shallowRef(null)

/** The user looks for a playlist for this song, see PlaylistSheet.vue @type {import('vue').ShallowRef<import('./parse').Song | null>} */
export const songToAdd = shallowRef(null)
/** The user gives a new playlist its name. With `songToAdd` it is the first song there */
export const isNamingPlaylist = ref(false)
