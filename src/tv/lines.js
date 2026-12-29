const LINE = 3

/**
 * A row without a title is a plain list: it stands in lines of three. Shorts are narrow, they stay in one row
 * @param {import('../renderer/helpers/api/tv-parser').TvRow[]} rows
 */
export function toLines(rows) {
  return rows.flatMap((row) => {
    if (row.title || row.kind === 'short' || row.items.length <= LINE) { return [row] }
    return Array.from({ length: Math.ceil(row.items.length / LINE) }, (_, index) => {
      return { ...row, items: row.items.slice(index * LINE, (index + 1) * LINE) }
    })
  })
}

/**
 * Two lines of videos, the channels and playlists, and then all the other videos
 * @param {object[]} results of the search
 */
export function toResultRows(results) {
  const row = (kind, items, title = '') => ({ title, kind, items, continuation: null })
  const videos = toLines([row('video', results.filter(({ videoId }) => videoId))])
  const channels = results.filter(({ type }) => type === 'channel')
  const playlists = results.filter(({ type }) => type === 'playlist')
  return [...videos.slice(0, 2), row('channel', channels, 'Channels'), row('playlist', playlists, 'Playlists'), ...videos.slice(2)]
    .filter(({ items }) => items.length > 0)
}
