/**
 * The order of a search (owner's wish): the song itself, its artist, the lists that have it, then everything else.
 * This file has no imports, so that the tests can use it without a build.
 */

/** Each list is one more question to YouTube, so only the likely ones are opened */
const MOST_OPENED = 3
const MOST_ALBUMS = 3

/** Whole words, without "(Official Video)" and "[Remastered]" @param {string} text */
function words(text) {
  const find = (part) => part.toLowerCase().replaceAll('ё', 'е').match(/[\p{L}\p{N}]+/gu)
  return ` ${(find(text.replaceAll(/\([^)]*\)|\[[^\]]*\]/g, ' ')) ?? find(text) ?? []).join(' ')} `
}

/** @param {string} text @param {string} part */
const has = (text, part) => words(part).trim() !== '' && words(text).includes(words(part))

/** @param {import('./parse').Song} a @param {import('./parse').Song} b */
export const isSameSong = (a, b) => a.videoId === b.videoId || (nameOf(a) === nameOf(b) && hasSameArtist(a, b))

/** The track may be of "Daft Punk, Julian Casablancas" and the video of "Daft Punk" @param {import('./parse').Song} a @param {import('./parse').Song} b */
function hasSameArtist(a, b) {
  const [some, others] = [a, b].map(({ artist }) => [artist, ...artist.split(/,|&| и | and /)].map(words))
  return some.some(one => others.includes(one))
}

/** "Queen - Radio Ga Ga (Official Video)" of Queen is "Radio Ga Ga" @param {import('./parse').Song} song */
function nameOf({ title, artist }) {
  const [name, by] = [words(title), words(artist)]
  return by.trim() && name.length > by.length && name.startsWith(by) ? name.slice(by.length - 1) : name
}

const ANOTHER_RECORDING = /\b(?:live|concert|remix|acoustic|instrumental|karaoke)\b/i

/**
 * @param {import('./parse').Song} song
 * @param {(import('./parse').Song | import('./parse').Page)[]} items in the order of YouTube
 * @returns {string | undefined} its music video. The one of a concert only when there is no other
 */
export function findClip(song, items) {
  const clips = items.filter(item => item.clipId && isSameSong(item, song))
  const isOther = ANOTHER_RECORDING.test(song.title)
  return (clips.find(({ title }) => ANOTHER_RECORDING.test(title) === isOther) ?? clips[0])?.clipId
}

/**
 * A track with its cover has no video of its own, but the same page often has the music video of the song too
 * @template {{ items: (import('./parse').Song | import('./parse').Page)[] }} T
 * @param {T[]} shelves
 * @returns {T[]}
 */
export function withClips(shelves) {
  const all = shelves.flatMap(({ items }) => items)
  return shelves.map(shelf => ({
    ...shelf,
    items: shelf.items.map(item => item.type === 'song' && !item.clipId ? { ...item, clipId: findClip(item, all) } : item)
  }))
}

/**
 * The song that was searched for, and its artist
 * @param {string} query
 * @param {(import('./parse').Song | import('./parse').Page)[]} items in the order of YouTube
 * @returns {{ song: import('./parse').Song, artist: import('./parse').Page } | null} null leaves the order as it is
 */
export function findSong(query, items) {
  const [first] = items
  const songs = items.filter(({ type }) => type === 'song')
  // "Queen Bohemian Rhapsody" may have the artist as the best answer, and "Queen" alone asks for no song
  const best = first?.type === 'song'
    ? first
    : first?.isArtist && songs.find(({ title }) => has(query, title) && words(title) !== words(first.title))
  if (!best) { return null }
  // The track with its cover rather than the video of the same song
  const song = songs.find(other => isSameSong(other, best) && !other.picture.includes('i.ytimg.com')) ?? best

  const id = song.artistId ?? songs.find(({ artist, artistId }) => artistId && words(artist) === words(song.artist))?.artistId
  const artist = items.find(({ isArtist, browseId, title }) => isArtist && (id ? browseId === id : words(title) === words(song.artist)))
  if (artist) { return { song, artist } }
  return id ? { song, artist: { type: 'page', browseId: id, params: undefined, title: song.artist, subtitle: '', picture: '', isArtist: true } } : null
}

/**
 * The albums with the song, then the artist's own playlists with it, one after another
 * @param {{ song: import('./parse').Song, artist: import('./parse').Page }} found
 * @param {(import('./parse').Song | import('./parse').Page)[]} items
 * @param {(browseId: string) => Promise<import('./parse').MusicPage>} getPage
 * @returns {AsyncGenerator<import('./parse').Page>}
 */
export async function * listsWithSong({ song, artist }, items, getPage) {
  const { shelves } = await getPage(artist.browseId)
  let opened = 0

  const same = [song, ...shelves.flatMap(shelf => shelf.items), ...items].filter(other => other.type === 'song' && other.albumId &&
    words(other.title) === words(song.title) && (other.artistId === artist.browseId || words(other.artist) === words(artist.title)))
  for (const id of [...new Set(same.map(({ albumId }) => albumId))].slice(0, MOST_ALBUMS)) {
    const known = items.find(({ browseId }) => browseId === id)
    const named = same.find(({ albumId, album }) => albumId === id && album)
    if (known) {
      yield known
    } else if (named) {
      yield pageOf(id, named.album, artist.title, named.picture)
    } else if (opened === 0) {
      opened++
      const { header } = await getPage(id)
      if (header) { yield pageOf(id, header.title, header.subtitle, header.picture) }
    }
  }

  // The playlists of YouTube Music itself have other ids
  const playlists = shelves.filter(shelf => shelf.items.every(({ browseId }) => browseId?.startsWith('VLPL'))).flatMap(shelf => shelf.items)
  playlists.sort((a, b) => has(b.title, song.title) - has(a.title, song.title))
  for (const playlist of playlists.slice(0, MOST_OPENED - opened)) {
    // shortcut: only the first 100 songs of a playlist, ask for the next parts if the right ones are missed
    const page = await getPage(playlist.browseId)
    const isThere = page.shelves.some(shelf => shelf.items.some(({ type, videoId, title }) => type === 'song' && (videoId === song.videoId || has(title, song.title))))
    if (isThere) { yield playlist }
  }
}

const pageOf = (browseId, title, subtitle, picture) => ({ type: 'page', browseId, params: undefined, title, subtitle, picture, isArtist: false })

/** The songs of the user's playlists that were searched for @param {string} query @param {import('./parse').Song[]} songs */
export const ownSongs = (query, songs) => songs.filter(({ title, artist }) => {
  const known = words(`${title} ${artist}`)
  return words(query).trim() !== '' && words(query).trim().split(' ').every(word => known.includes(` ${word}`))
})
