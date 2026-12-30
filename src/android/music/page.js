/** What a page of the music shows and plays, without its look: the phone and the TV have pages of their own */

import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import store from '../../renderer/store/index'

import { showToast } from '../../renderer/helpers/utils'
import { offline } from '../offline/offline'
import { getMorePage, getMusicPage, searchMore, searchMusic } from './api'
import { colorOfCover } from './cover'
import { playList, playMix, playSongs } from './player'
import { loadPlaylistsOnce, songsOf as songsOfPlaylist } from './playlists'
import { findSong, isSameSong, listsWithSong, ownSongs, withClips } from './search-order'

const HOME = 'FEmusic_home'

/** @param {import('./parse').Shelf} shelf */
export const songsOf = (shelf) => shelf.items.filter(({ type }) => type === 'song')
/** Songs with their covers, not videos @param {import('./parse').Shelf} shelf */
export const isSongs = (shelf) => shelf.items.length > 0 && songsOf(shelf).length === shelf.items.length && !shelf.items[0].picture.includes('i.ytimg.com')

/** @param {{ id: string, params?: string, query: string, kind?: string }} props `kind` belongs to the search */
export function useMusicPage(props) {
  const { t } = useI18n()

  /** @type {import('vue').ShallowRef<import('./parse').MusicPage | null>} */
  const page = shallowRef(null)
  /** @type {import('vue').ShallowRef<import('./parse').Shelf[]>} */
  const shelves = shallowRef([])
  const continuation = ref(null)
  const isLoading = ref(false)
  const isLoadingMore = ref(false)
  const error = ref('')

  let run = 0

  async function load() {
    const current = ++run
    isLoading.value = true
    isLoadingMore.value = false
    error.value = ''
    shelves.value = []
    continuation.value = null
    // The moods stay while their page loads
    if (props.id || props.query) { page.value = null }
    // From one search to the next the colour changes without a flash
    if (!props.query) { tint(null) }
    try {
      const answer = await (props.query ? searchMusic(props.query, props.kind) : getMusicPage(props.id || HOME, props.params))
      if (current !== run) { return }
      page.value = answer
      shelves.value = withClips(answer.shelves)
      continuation.value = answer.continuation
      if (props.query) { props.kind ? tint(null) : orderSearch(current) }
    } catch (reason) {
      console.error(reason)
      if (current === run) { error.value = offline.network.online ? `${t('App.YouTube Music does not answer')}: ${reason.message}` : t('App.No internet') }
    }
    if (current === run) { isLoading.value = false }
  }
  watch(props, load, { immediate: true })

  /** The page takes the colour of the song that was found (owner's wish) @param {import('./parse').Song | null} song */
  async function tint(song) {
    const current = run
    const color = song?.picture ? await colorOfCover(song.picture) : null
    if (current === run) { document.documentElement.style.setProperty('--search-tint', color ? `hsl(${color} 50% / 24%)` : 'transparent') }
  }
  onBeforeUnmount(() => {
    run++
    document.documentElement.style.removeProperty('--search-tint')
  })

  /** @param {number} current */
  async function orderSearch(current) {
    const [all, ...others] = shelves.value
    const shelf = (title, items, more) => ({ title, strapline: '', items, isRow: false, more: null, ...more })
    const ownItems = ownSongs(props.query, [...new Map(Object.values(offline.playlists).flatMap(songsOfPlaylist).map(song => [song.videoId, song])).values()])
    const [{ items: own }] = withClips([{ items: ownItems }, ...shelves.value])
    const ownShelf = own.length > 0 ? [shelf(t('App.In your playlists'), own)] : []
    const found = all ? findSong(props.query, all.items) : null
    tint(own[0] ?? found?.song ?? null)
    if (!found) {
      if (own.length > 0) { shelves.value = [...ownShelf, ...all ? [{ ...all, title: t('App.Search results') }] : [], ...others] }
      return
    }

    const { song, artist } = found
    const isOwn = own.some(other => isSameSong(other, song))
    const lists = shelf(t('App.Lists with the song'), [], { isRow: true, isFilling: true })
    shelves.value = [
      ...ownShelf,
      ...isOwn ? [] : [shelf(t('App.Best match'), [song])],
      shelf(t('App.Artist'), [artist]),
      lists,
      { ...all, title: t('App.Search results'), items: all.items.filter(item => item !== artist && (isOwn || item !== song)) },
      ...others
    ]
    const replace = (shelfNow, change) => { shelves.value = shelves.value.map(one => one.title === shelfNow.title ? { ...one, ...change } : one) }
    const items = []
    try {
      for await (const list of listsWithSong(found, all.items, getMusicPage)) {
        if (current !== run) { return }
        items.push(list)
        replace(lists, { items: [...items] })
      }
      if (!artist.picture) {
        const { header } = await getMusicPage(artist.browseId)
        if (current === run && header) { replace({ title: t('App.Artist') }, { items: [{ ...artist, picture: header.picture }] }) }
      }
    } catch (reason) {
      console.warn('The lists with the song did not come', reason)
    }
    if (current === run) { shelves.value = shelves.value.filter(one => one.title !== lists.title || items.length > 0) }
  }

  const isHome = computed(() => !props.id && !props.query && !props.params)
  const isSignedIn = computed(() => store.getters.getSignedIn)
  const ownPlaylists = computed(() => Object.values(offline.playlists).map((playlist) => ({
    type: 'page',
    to: `/music/playlist/${playlist.id}`,
    title: playlist.title,
    subtitle: playlist.songs.length > 0 ? t('App.Song count', { count: playlist.songs.length }) : '',
    picture: songsOfPlaylist(playlist)[0]?.picture ?? ''
  })))
  watch([isHome, isSignedIn], ([home, signedIn]) => {
    if (home && signedIn && offline.network.online) { loadPlaylistsOnce() }
  }, { immediate: true })

  async function loadMore() {
    const current = run
    isLoadingMore.value = true
    try {
      const more = await (props.query ? searchMore : getMorePage)(continuation.value)
      if (current !== run) { return }
      // The next songs of a list belong to the same shelf
      const [first, ...others] = more.shelves
      const last = shelves.value.at(-1)
      shelves.value = first && !first.title && last && !last.isRow
        ? [...shelves.value.slice(0, -1), { ...last, items: [...last.items, ...first.items] }, ...others]
        : [...shelves.value, ...more.shelves]
      continuation.value = more.shelves.length > 0 ? more.continuation : null
    } catch (reason) {
      console.warn('No more music', reason)
      if (current === run) { continuation.value = null }
    } finally {
      if (current === run) { isLoadingMore.value = false }
    }
  }

  const chips = computed(() => {
    if (props.query) {
      const path = `/music/search/${encodeURIComponent(props.query)}`
      return [undefined, 'songs', 'albums', 'artists'].map(kind => ({
        title: { songs: t('App.Songs'), albums: t('App.Albums'), artists: t('App.Artists') }[kind] ?? t('App.All'),
        isSelected: props.kind === kind,
        to: { path, query: kind ? { kind } : {} }
      }))
    }
    if (props.id) { return [] }
    // The chosen one leads back
    return page.value?.chips.filter(({ browseId }) => browseId === HOME).map(({ title, params, isSelected }) => (
      { title, isSelected, to: { path: '/music', query: isSelected ? {} : { params } } }
    )) ?? []
  })

  /** The list of an album or a playlist, or the best songs of an artist */
  const songShelf = computed(() => shelves.value.find(shelf => !shelf.isRow) ?? { items: [] })
  const songs = computed(() => songsOf(songShelf.value))

  /** A long list comes in parts, and it plays to its end also when the page shows only the first ones @param {import('./parse').Shelf} shelf */
  function restOf(shelf) {
    if (!continuation.value || shelf.isRow || shelf !== shelves.value.at(-1)) { return null }
    return {
      continuation: continuation.value,
      ask: async (token) => {
        const { shelves: [next], continuation: following } = await getMorePage(token)
        return { songs: next ? songsOf(next) : [], continuation: next ? following : null }
      }
    }
  }

  /** @param {boolean} isShuffled */
  const playAll = (isShuffled) => playSongs(songs.value, { title: page.value.header.title, from: props.id, isShuffled, rest: restOf(songShelf.value) })

  /**
   * @param {import('./parse').Shelf} shelf
   * @param {import('./parse').Song} item
   */
  function play(shelf, item) {
    if (page.value.header) {
      const list = songsOf(shelf)
      playSongs(list, { index: list.indexOf(item), title: page.value.header.title, from: props.id, rest: restOf(shelf) })
    } else {
      playMix(item)
    }
  }

  function startMix() {
    const { mix, title } = page.value.header
    playList(mix, title).catch(reason => showToast(`${t('App.YouTube Music does not answer')}: ${reason.message}`))
  }

  return { chips, continuation, error, isHome, isLoading, isLoadingMore, isSignedIn, load, loadMore, ownPlaylists, page, play, playAll, shelves, songs, startMix }
}
