/** Music playlists of the account have it before their name, so that they stand in the music and not among the videos */
const MARK = '♪'
/** @param {string} title */
export const isMusicTitle = (title) => title.startsWith(MARK)
/** @param {string} title */
export const withMark = (title) => `${MARK} ${title.trim()}`
/** @param {string} title */
export const withoutMark = (title) => isMusicTitle(title) ? title.slice(MARK.length).trim() : title
