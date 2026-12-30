import { shallowRef } from 'vue'

/** The video or the song whose menu is open */
export const menuVideo = shallowRef(null)

/** @param {{ videoId: string, title: string, author: string, authorId?: string } | import('../android/music/parse').Song} video */
export function openCardMenu(video) { menuVideo.value = video }
