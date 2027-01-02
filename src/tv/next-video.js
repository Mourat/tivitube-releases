/** Opened since the app started. Without the account YouTube does not know them, and could offer the same two videos by turns */
const opened = new Set()

/** @param {string} id */
export function noteOpened(id) { opened.add(id) }

/**
 * What plays after a video: YouTube names one itself, usually of the same channel or about the same
 * @template {{ videoId: string, isShort?: boolean, liveNow?: boolean, isUpcoming?: boolean }} Video
 * @param {Video | null} offered by YouTube itself
 * @param {Video[]} recommended
 * @returns {Video | undefined}
 */
export function chooseNext(offered, recommended) {
  const first = offered && (recommended.find(({ videoId }) => videoId === offered.videoId) ?? offered)
  const videos = [first, ...recommended.filter(({ isShort, liveNow, isUpcoming }) => !isShort && !liveNow && !isUpcoming)].filter(Boolean)
  return videos.find(({ videoId }) => !opened.has(videoId)) ?? videos[0]
}
