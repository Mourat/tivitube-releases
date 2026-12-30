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

/** Square cards in one line */
const SONG_LINE = 5

/**
 * Only the pictures of videos are wide
 * @param {import('../android/music/parse').Shelf[]} shelves
 * @param {string | null} continuation the last shelf goes on with it
 * @param {string} showAll the words on the last card of a row that has a page of its own
 */
export function toMusicRows(shelves, continuation, showAll) {
  return shelves.flatMap((shelf) => {
    const { title, isRow, more } = shelf
    // Its page is the last card of the row
    const items = more && title ? [...shelf.items, { type: 'page', ...more, title: showAll, subtitle: '', picture: '' }] : shelf.items
    const isLast = shelf === shelves.at(-1) && !isRow
    const kind = items.every(({ isArtist }) => isArtist) ? 'channel' : items[0]?.picture.includes('i.ytimg.com') ? 'video' : 'song'
    const row = { title, kind, items, shelf, continuation: isLast ? continuation : null }
    if (title || items.length <= SONG_LINE) { return [row] }
    return Array.from({ length: Math.ceil(items.length / SONG_LINE) }, (_, i) => ({ ...row, items: items.slice(i * SONG_LINE, (i + 1) * SONG_LINE), continuation: null }))
  }).filter(({ items }) => items.length > 0)
}
