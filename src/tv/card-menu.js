import { shallowRef } from 'vue'

/** The video whose menu is open */
export const menuVideo = shallowRef(null)

/** @param {{ videoId: string, title: string, author: string, authorId?: string }} video */
export function openCardMenu(video) { menuVideo.value = video }
