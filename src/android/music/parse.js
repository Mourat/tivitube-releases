/**
 * Reads the pages of YouTube Music (client WEB_REMIX).
 * This file has no imports, so that the tests can use it without a build.
 */

/**
 * @typedef {object} Song
 * @property {'song'} type
 * @property {string} videoId
 * @property {string} title
 * @property {string} artist
 * @property {string} subtitle
 * @property {string} duration as text, empty when the page does not tell it
 * @property {string} picture
 * @property {string | undefined} artistId
 * @property {string | undefined} albumId
 * @property {string | undefined} album its name, when the line below the title has it
 * @property {string} number of a track in an album
 */

/**
 * @typedef {object} Page an album, an artist or a playlist
 * @property {'page'} type
 * @property {string} browseId
 * @property {string | undefined} params
 * @property {string} title
 * @property {string} subtitle
 * @property {string} picture
 * @property {boolean} isArtist
 */

/** @typedef {{ title: string, strapline: string, items: (Song | Page)[], isRow: boolean, more: { browseId: string, params?: string } | null }} Shelf */

/**
 * @typedef {object} MusicPage
 * @property {{ title: string, subtitle: string, artist: string, artistId: string | undefined, description: string, picture: string, isArtist: boolean, mix: Mix | null } | null} header
 * @property {{ title: string, browseId: string, params: string, isSelected: boolean }[]} chips
 * @property {Shelf[]} shelves
 * @property {string | null} continuation
 */

/** @typedef {{ videoId?: string, playlistId?: string, params?: string }} Mix what `next` needs */

const HEADERS = ['musicResponsiveHeaderRenderer', 'musicImmersiveHeaderRenderer', 'musicVisualHeaderRenderer', 'musicDetailHeaderRenderer', 'musicHeaderRenderer']
const SHELVES = ['musicCarouselShelfRenderer', 'musicShelfRenderer', 'musicPlaylistShelfRenderer', 'gridRenderer']
const ITEMS = ['musicResponsiveListItemRenderer', 'musicTwoRowItemRenderer', 'musicCardShelfRenderer']
const TIME = /^\d+(?::\d\d)+$/

/** @returns {MusicPage} */
export function parseMusicPage(data) {
  const header = parseHeader(findAll(data, HEADERS)[0]?.[1])
  /** @type {Shelf[]} */
  const shelves = []
  let loose = null

  // A page of the search and the continuation of a list have items without a shelf
  for (const [name, shelf] of findAll(data, [...SHELVES, ...ITEMS])) {
    if (SHELVES.includes(name)) {
      loose = null
      shelves.push(parseShelf(name, shelf))
      continue
    }
    if (!loose) {
      loose = { title: '', strapline: '', items: [], isRow: false, more: null }
      shelves.push(loose)
    }
    loose.items.push(...name === 'musicCardShelfRenderer' ? parseCard(shelf) : [parseItem(name, shelf)])
  }

  for (const shelf of shelves) {
    shelf.items = shelf.items.filter(Boolean)
    if (header && !header.isArtist) {
      // The tracks of an album have neither a picture nor an artist of their own
      shelf.items = shelf.items.map(item => item.type === 'song'
        ? { ...item, picture: item.picture || header.picture, artist: item.artist || header.artist, artistId: item.artistId ?? header.artistId }
        : item)
    }
  }

  return {
    header,
    chips: findAll(data, ['chipCloudChipRenderer']).map(([, chip]) => {
      const { browseId, params } = chip.navigationEndpoint?.browseEndpoint ?? {}
      return { title: getText(chip.text), browseId, params, isSelected: chip.isSelected === true }
    }).filter(({ browseId }) => browseId),
    shelves: shelves.filter(({ items }) => items.length > 0),
    continuation: findAll(data, ['continuationItemRenderer'])[0]?.[1].continuationEndpoint?.continuationCommand?.token ??
      findAll(data, ['nextContinuationData'])[0]?.[1].continuation ?? null
  }
}

/** @returns {{ songs: Song[], title: string, continuation: string | null }} */
export function parseQueue(data) {
  const [, panel] = findAll(data, ['playlistPanelRenderer', 'playlistPanelContinuation'])[0] ?? []
  return {
    songs: findAll(panel, ['playlistPanelVideoWrapperRenderer', 'playlistPanelVideoRenderer']).map(([name, entry]) => {
      // A song that has a music video comes as a pair of both
      const pair = name === 'playlistPanelVideoWrapperRenderer'
      const song = pair ? entry.primaryRenderer?.playlistPanelVideoRenderer ?? {} : entry
      const other = pair ? entry.counterpart?.[0]?.counterpartRenderer?.playlistPanelVideoRenderer : null
      return { song, clipId: [song, other].find(item => item && isClip(item))?.videoId }
    }).map(({ song, clipId }) => ({
      type: 'song',
      videoId: song.videoId,
      title: getText(song.title),
      ...parseByline(song.longBylineText?.runs),
      duration: getText(song.lengthText),
      picture: getPicture(song),
      clipId,
      number: ''
    })).filter(({ videoId }) => videoId),
    title: getText(findAll(data, ['musicQueueHeaderRenderer'])[0]?.[1].subtitle),
    continuation: findAll(panel, ['nextRadioContinuationData', 'nextContinuationData'])[0]?.[1].continuation ?? null
  }
}

function parseHeader(header) {
  if (!header) { return null }
  const isArtist = header.playButton !== undefined || header.startRadioButton !== undefined
  const { artist, artistId } = parseByline(header.straplineTextOne?.runs)
  const radio = findAll(header.startRadioButton ?? header.menu ?? header.buttons, ['watchEndpoint', 'watchPlaylistEndpoint'])
    .map(([, endpoint]) => endpoint).find(({ playlistId }) => playlistId?.startsWith('RD'))
  return {
    title: getText(header.title),
    subtitle: [getText(header.subtitle), getText(header.secondSubtitle)].filter(Boolean).join(' • '),
    artist,
    artistId,
    description: getText(findAll(header.description, ['description'])[0]?.[1] ?? header.description),
    picture: getPicture(header),
    isArtist,
    mix: radio ? getMix(radio) : null
  }
}

function parseShelf(name, shelf) {
  const [, header] = findAll(shelf.header, ['musicCarouselShelfBasicHeaderRenderer', 'gridHeaderRenderer'])[0] ?? []
  const title = shelf.title ?? header?.title
  const link = shelf.bottomEndpoint ?? header?.moreContentButton?.buttonRenderer?.navigationEndpoint ?? title?.runs?.[0]?.navigationEndpoint
  return {
    title: getText(title),
    strapline: getText(header?.strapline),
    items: findAll(shelf.contents ?? shelf.items, ITEMS).map(([itemName, item]) => parseItem(itemName, item)),
    isRow: name === 'musicCarouselShelfRenderer',
    more: link?.browseEndpoint ? getPageLink(link.browseEndpoint) : null
  }
}

/** The best answer of a search, sometimes with the songs of an artist below it */
function parseCard(card) {
  const [run] = card.title?.runs ?? []
  const first = parseEntry(run?.navigationEndpoint ?? card.onTap, {
    title: getText(card.title),
    runs: card.subtitle?.runs,
    picture: getPicture(card),
    // "Song • Queen": the name is not always a link
    artist: getText(card.subtitle).split(' • ').filter(part => !TIME.test(part)).at(-1),
    isClip: isClip(run?.navigationEndpoint ?? card.onTap)
  })
  return [first, ...findAll(card.contents, ITEMS).map(([name, item]) => parseItem(name, item))]
}

/** An official music video, not a track with its cover */
const isClip = (item) => findAll(item, ['musicVideoType'])[0]?.[1] === 'MUSIC_VIDEO_TYPE_OMV'

/** @returns {Song | Page | null} */
function parseItem(name, item) {
  if (name === 'musicTwoRowItemRenderer') {
    return parseEntry(item.navigationEndpoint, { title: getText(item.title), runs: item.subtitle?.runs, picture: getPicture(item), menu: item.menu, isClip: isClip(item) })
  }

  const columns = item.flexColumns?.map(column => column.musicResponsiveListItemFlexColumnRenderer?.text) ?? []
  const fixed = item.fixedColumns?.map(column => column.musicResponsiveListItemFixedColumnRenderer?.text) ?? []
  const [title, ...others] = columns
  const texts = [...others, ...fixed].filter(text => getText(text))
  // What YouTube has taken away has no video, and its row is grey
  if (item.musicItemRendererDisplayPolicy === 'MUSIC_ITEM_RENDERER_DISPLAY_POLICY_GREY_OUT') { return null }
  if (findAll(item, ['musicVideoType'])[0]?.[1] === 'MUSIC_VIDEO_TYPE_PODCAST_EPISODE') { return null }

  return parseEntry(
    item.playlistItemData?.videoId
      ? { watchEndpoint: { videoId: item.playlistItemData.videoId } }
      : item.navigationEndpoint ?? title?.runs?.[0]?.navigationEndpoint ?? findAll(item.overlay, ['playNavigationEndpoint'])[0]?.[1],
    {
      title: getText(title),
      runs: texts.flatMap((text, i) => [...i > 0 ? [{ text: ' • ' }] : [], ...text.runs]),
      picture: getPicture({ thumbnail: item.thumbnail }),
      number: getText(item.index),
      // In an album this column is empty
      // "Song • Queen" in a search: the name is not always a link
      artist: (([first, second]) => second ?? first)(getText(others[0]).split(' • ')),
      // On the page of an artist: title, artist, plays, album, without links
      album: columns.length === 4 && !TIME.test(getText(columns[3])) ? getText(columns[3]) : undefined,
      menu: item.menu,
      isClip: isClip(item)
    }
  )
}

/** @returns {Song | Page | null} */
function parseEntry(endpoint, { title, runs, picture, number = '', artist, album, menu, isClip }) {
  const byline = parseByline(runs)
  if (endpoint?.watchEndpoint?.videoId) {
    const links = findAll(menu, ['browseEndpoint']).map(([, { browseId }]) => browseId)
    return {
      type: 'song',
      videoId: endpoint.watchEndpoint.videoId,
      title,
      ...byline,
      artist: byline.artistId ? byline.artist : artist ?? byline.artist,
      artistId: byline.artistId ?? links.find(isArtistId),
      albumId: byline.albumId ?? links.find(isAlbumId),
      album: byline.album ?? album,
      clipId: isClip ? endpoint.watchEndpoint.videoId : undefined,
      picture,
      number
    }
  }
  if (!endpoint?.browseEndpoint?.browseId) { return null }

  const link = getPageLink(endpoint.browseEndpoint)
  if (findAll(endpoint, ['pageType'])[0]?.[1] === 'MUSIC_PAGE_TYPE_USER_CHANNEL') { return null }
  // Podcasts have pages of another kind
  if (!/^(?:UC|MPREb|VL|MPLA|MPAD|FEmusic)/.test(link.browseId)) { return null }
  return { type: 'page', ...link, title, subtitle: byline.subtitle, picture, isArtist: isArtistId(link.browseId) }
}

const isArtistId = (id) => /^(?:UC|MPLAUC)/.test(id)
const isAlbumId = (id) => id.startsWith('MPREb')

/** The line below a title: "Song • Queen • A Night At The Opera • 5:55" */
function parseByline(runs = []) {
  const idOf = (run) => run.navigationEndpoint?.browseEndpoint?.browseId ?? ''
  const parts = runs.map(run => run.text).join('').split(' • ').map(part => part.trim())
  const duration = parts.find(part => TIME.test(part)) ?? ''
  const artists = runs.filter(run => isArtistId(idOf(run)))
  const shown = parts.filter(part => part && part !== duration)
  return {
    artist: artists.map(run => run.text).join(', ') || (shown[0] ?? ''),
    artistId: artists.length > 0 ? idOf(artists[0]) : undefined,
    albumId: runs.map(idOf).find(isAlbumId),
    album: runs.find(run => isAlbumId(idOf(run)))?.text,
    subtitle: shown.join(' • '),
    duration
  }
}

const getPageLink = ({ browseId, params }) => ({ browseId, params })
const getMix = ({ videoId, playlistId, params }) => ({ videoId, playlistId, params })

/** @returns {string} */
function getText(text) {
  return text?.simpleText ?? text?.runs?.map(run => run.text).join('') ?? ''
}

/** The largest one that the page has */
function getPicture(item) {
  const pictures = findAll(item?.thumbnail ?? item?.thumbnailRenderer, ['thumbnails'])[0]?.[1]
  return pictures?.at(-1)?.url ?? ''
}

/**
 * @param {string} url
 * @param {number} size in pixels of the screen. Only the covers can be asked for in any size, not the pictures of videos
 */
export function resizePicture(url, size) {
  return url.replace(/=w\d+-h\d+/, `=w${size}-h${size}`)
}

/**
 * In the order of the page, without looking into what was found
 * @param {any} data
 * @param {string[]} names
 * @param {[string, any][]} [found]
 * @returns {[string, any][]}
 */
function findAll(data, names, found = []) {
  if (Array.isArray(data)) {
    data.forEach(value => findAll(value, names, found))
  } else if (data && typeof data === 'object') {
    for (const [name, value] of Object.entries(data)) {
      // The same song as a video
      if (name === 'counterpart') { continue }
      if (names.includes(name)) { found.push([name, value]) } else { findAll(value, names, found) }
    }
  }
  return found
}
