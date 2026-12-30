/** Made-up pages of YouTube Music, in the form of its real answers (2026-12-29) */

const text = (...runs) => ({ runs: runs.map(run => typeof run === 'string' ? { text: run } : { text: run[0], navigationEndpoint: { browseEndpoint: { browseId: run[1] } } }) })
const songId = number => `testvid${String(number).padStart(4, '0')}`
const range = (length, from = 1) => Array.from({ length }, (_, i) => from + i)
const picture = number => ({ musicThumbnailRenderer: { thumbnail: { thumbnails: [60, 226].map(size => ({ url: `https://yt3.ggpht.com/${songId(number)}=w${size}-h${size}-l90-rj`, width: size, height: size })) } } })
const menu = number => ({ menuRenderer: { items: [{ menuNavigationItemRenderer: { navigationEndpoint: { browseEndpoint: { browseId: `MPREb_${number}` } } } }] } })

const card = (number, title, subtitle, navigationEndpoint) => ({ musicTwoRowItemRenderer: {
  thumbnailRenderer: picture(number), title: text(title), subtitle: text(...subtitle), navigationEndpoint, aspectRatio: 'MUSIC_TWO_ROW_ITEM_THUMBNAIL_ASPECT_RATIO_SQUARE'
} })
const page = browseId => ({ browseEndpoint: { browseId } })

const row = (number, columns, { index, hasPicture = true, link, isClip } = {}) => ({ musicResponsiveListItemRenderer: {
  ...hasPicture && { thumbnail: picture(number) },
  ...index && { index: text(String(index)) },
  flexColumns: columns.map(column => ({ musicResponsiveListItemFlexColumnRenderer: { text: column } })),
  ...link ? { navigationEndpoint: link } : { playlistItemData: { videoId: songId(number) }, ...!isClip && { menu: menu(number) } },
  ...isClip && { overlay: { musicItemThumbnailOverlayRenderer: { content: { musicPlayButtonRenderer: { playNavigationEndpoint: { watchEndpoint: {
    videoId: songId(number), watchEndpointMusicSupportedConfigs: { watchEndpointMusicConfig: { musicVideoType: 'MUSIC_VIDEO_TYPE_OMV' } }
  } } } } } } }
} })
const song = number => row(number, [text(`Song ${number}`), text([`Artist ${number}`, `UCartist${number}`]), text(`${number} M plays`)])
const album = number => card(200 + number, `Album ${number}`, ['Album', ' • ', '1975'], page(`MPREb_${number}`))
const playlist = number => card(300 + number, `Playlist ${number}`, ['Artist 1', ', ', 'Artist 2'], page(`VLRDtest${number}`))

const shelf = (title, contents, more) => ({ musicCarouselShelfRenderer: {
  header: { musicCarouselShelfBasicHeaderRenderer: { title: text(title), ...more && { moreContentButton: { buttonRenderer: { navigationEndpoint: page(more) } } } } }, contents
} })
const sections = (contents, rest) => ({ sectionListRenderer: { contents, ...rest } })
const oneColumn = (content, rest) => ({ contents: { singleColumnBrowseResultsRenderer: { tabs: [{ tabRenderer: { content } }] } }, ...rest })
const twoColumns = (header, content) => ({ contents: { twoColumnBrowseResultsRenderer: { secondaryContents: content, tabs: [{ tabRenderer: { content: sections([header]) } }] } } })

const header = (number, title, artist, subtitle, second) => ({ musicResponsiveHeaderRenderer: {
  thumbnail: picture(number), title: text(title), subtitle: text(...subtitle), secondSubtitle: text(...second), ...artist && { straplineTextOne: text(artist) },
  description: { musicDescriptionShelfRenderer: { description: text('What this is about.') } }
} })

/** @param {{ browseId?: string, params?: string, continuation?: string }} request */
export function musicPage({ browseId = '', params, continuation }) {
  if (continuation) {
    return { onResponseReceivedActions: [{ appendContinuationItemsAction: { continuationItems: range(4, 61).map(song) } }] }
  }

  if (browseId.startsWith('MPREb_')) {
    const number = Number(browseId.slice(6))
    const tracks = range(12).map(i => row(number * 20 + i, [text(`Track ${i}`), { }, text('11 M plays'), text(`3:0${i % 10}`)], { index: i, hasPicture: false }))
    tracks[11].musicResponsiveListItemRenderer.musicItemRendererDisplayPolicy = 'MUSIC_ITEM_RENDERER_DISPLAY_POLICY_GREY_OUT'
    return twoColumns(
      header(200 + number, `Album ${number}`, [`Artist ${number}`, `UCartist${number}`], ['Album', ' • ', '1975'], ['12 songs', ' • ', '43 minutes']),
      sections([{ musicShelfRenderer: { contents: tracks } }, shelf('Other versions', [album(number + 1)])])
    )
  }

  if (browseId.startsWith('VL')) {
    return twoColumns(
      header(301, `Playlist ${browseId.slice(8) || 'all'}`, null, ['Playlist', ' • ', '2026'], ['24 songs', ' • ', '2 hours']),
      sections([{ musicPlaylistShelfRenderer: { contents: [
        ...range(20, browseId === 'VLPLhits' ? 1 : 41).map(song),
        { continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token: `more:${browseId}` } } } }
      ] } }])
    )
  }

  if (browseId.startsWith('UC')) {
    return oneColumn(sections([
      { musicShelfRenderer: { title: text('Top songs'), contents: range(5).map(song), bottomText: text('Show all'), bottomEndpoint: page('VLOLAKall') } },
      shelf('Albums', range(8).map(album), 'MPADUCartist'),
      shelf('Playlists by the artist', [['Live', 'VLPLlive'], ['Greatest hits', 'VLPLhits']].map(([title, id], i) => card(310 + i, title, ['Playlist'], page(id))))
    ]), { header: { musicImmersiveHeaderRenderer: {
      title: text(`Artist ${browseId.slice(8)}`),
      thumbnail: picture(400),
      description: text('A made-up artist.'),
      playButton: { buttonRenderer: { navigationEndpoint: { watchEndpoint: { videoId: songId(1), playlistId: 'PLshuffle' } } } },
      startRadioButton: { buttonRenderer: { navigationEndpoint: { watchEndpoint: { videoId: songId(1), playlistId: 'RDEMartist', params: 'wAEB' } } } }
    } } })
  }

  const mood = params ? `${params}: ` : ''
  return oneColumn(sections([
    shelf(`${mood}Shelf 1`, range(10).map(playlist)),
    shelf(`${mood}Songs for you`, range(12).map(song)),
    shelf(`${mood}Shelf 2`, range(10).map(album))
  ], { header: { chipCloudRenderer: { chips: range(8).map(number => ({ chipCloudChipRenderer: {
    text: text(`Mood ${number}`), isSelected: params === `mood${number}`, navigationEndpoint: { browseEndpoint: { browseId: 'FEmusic_home', params: `mood${number}` } }
  } })) } } }))
}

/** @param {{ query?: string, params?: string }} request */
export function musicSearch({ query, params }) {
  const items = [{ musicCardShelfRenderer: {
    title: { runs: [{ text: query, navigationEndpoint: { watchEndpoint: { videoId: songId(1) } } }] },
    subtitle: text('Song', ' • ', ['Artist 1', 'UCartist1'], ' • ', '5:55'),
    thumbnail: picture(1)
  } }, ...[
    row(401, [text('Artist 1'), text('Artist • 158 M')], { link: page('UCartist1') }),
    row(201, [text('Album 1'), text('Album', ' • ', ['Artist 1', 'UCartist1'], ' • ', '2018')], { link: page('MPREb_1') }),
    ...range(20, 2).map(number => row(number, [text(`Song ${number}`), text('Song', ' • ', [`Artist ${number}`, `UCartist${number}`], ' • ', [`Album ${number}`, `MPREb_${number}`], ' • ', '1:00')], { isClip: number % 5 === 0 })),
    row(31, [text(query), text('Video', ' • ', ['Artist 1', 'UCartist1'], ' • ', '9 M views', ' • ', '5:59')], { isClip: true })
  ].map(item => ({ itemSectionRenderer: { contents: [item] } }))]
  return { contents: { tabbedSearchResultsRenderer: { tabs: [{ tabRenderer: { content: sections(query === 'nothing' ? [] : params ? items.slice(3) : items) } }] } } }
}

/** @param {{ videoId?: string, continuation?: string }} request */
export function musicQueue({ videoId, continuation }) {
  const first = continuation ? Number(continuation) : Number(videoId.slice(7))
  const entry = (number, type = 'ATV') => ({ playlistPanelVideoRenderer: {
    videoId: songId(number),
    navigationEndpoint: { watchEndpoint: { videoId: songId(number), watchEndpointMusicSupportedConfigs: { watchEndpointMusicConfig: { musicVideoType: `MUSIC_VIDEO_TYPE_${type}` } } } },
    title: text(`Song ${number}`),
    longBylineText: text([`Artist ${number}`, `UCartist${number}`], ' • ', [`Album ${number}`, `MPREb_${number}`], ' • ', '1977'),
    lengthText: text('1:00'),
    thumbnail: picture(number).musicThumbnailRenderer.thumbnail
  } })
  // Every third song has a music video
  const contents = range(continuation ? 10 : 6, first).map(number => number % 3
    ? entry(number)
    : { playlistPanelVideoWrapperRenderer: { primaryRenderer: entry(number), counterpart: [{ counterpartRenderer: entry(500 + number, 'OMV') }] } })
  const panel = { contents, continuations: [{ nextRadioContinuationData: { continuation: String(first + contents.length) } }] }
  return continuation
    ? { continuationContents: { playlistPanelContinuation: panel } }
    : { contents: { musicQueueRenderer: { header: { musicQueueHeaderRenderer: { title: text('From:'), subtitle: text('Mix') } }, content: { playlistPanelRenderer: panel } } } }
}
