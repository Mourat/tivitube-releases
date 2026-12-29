/** Stands in for the parts of src/android that a TV has no use for: casting, saved videos and the small video in the corner */

import { reactive } from 'vue'

export default {}

export const cast = reactive({ tv: null })
export const getSaved = () => undefined
export const addressOf = () => undefined
export const offerVideo = () => {}
