import { ref } from 'vue'

/** How many loaders of whole pages are shown now. Two pages can overlap for a moment, so it is not a boolean */
export const pageLoaders = ref(0)
