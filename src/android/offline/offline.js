/**
 * Videos and songs that play without the internet. One after another is loaded with pauses, because YouTube blocks an address
 * that asks for much at once. The files and the list lie in the storage of the app (Offline.kt).
 */

import { computed, reactive, watch } from 'vue'

import i18n from '../../renderer/i18n/index'
import router from '../../renderer/router/index'
import store from '../../renderer/store/index'
import { getVoiceLanguage, LIVE_VOICE } from '../../renderer/helpers/player/voice-languages'
import { orderTranslation, translateVideo } from '../../main/yandex'
import { ask, listen, send } from '../bridge'
import { getOffered } from '../relay'
import { toVtt } from './captions'
import { getSource, loadCaptions, loadItem, SourceError } from './load'
import { fileOf, filesOf, findOrphans, keyOf, mayLoad, nextItem, savedList, voiceLanguageOf, wantedSongs } from './rules'
import { fetchVoice, needsVoice } from './voice'

const ADDRESS = 'https://www.youtube.com/tivitube/offline/'
/** In milliseconds, between two files */
const PAUSE = 15_000
/** In milliseconds, after YouTube refuses. A block lasts for hours, and then the next start of the app goes on */
const REFUSED_WAITS = [10, 30, 60, 120].map(minutes => minutes * 60_000)
const TRIES = 2

/** @typedef {import('./rules').Item} Item */
/** @typedef {{ id: string, title: string, songs: import('../music/parse').Song[], isOffline: boolean, checked: number }} Playlist `checked`: when YouTube told its songs */

export const offline = reactive({
  network: { online: true, metered: false },
  /** @type {Record<string, Item>} */
  items: {},
  /** The music playlists of the account @type {Record<string, Playlist>} */
  playlists: {},
  /** What the account does not know of the songs that were added here: the cover, the artist @type {Record<string, import('../music/parse').Song>} */
  songs: {},
  isRefused: false,
  /** Part of the present file */
  progress: 0,
  /** The files for other players by the id of the video: ready in percent, or -1 when it did not work @type {Record<string, number>} */
  films: {}
})

const items = computed(() => Object.values(offline.items))
export const savedVideos = computed(() => items.value.filter(({ kind }) => kind === 'video').reverse())
const isAllowed = computed(() => mayLoad(offline.network, store.getters.getDownloadOverMobile))
/** Something waits for a better network */
export const needsWifi = computed(() => !isAllowed.value && items.value.some(({ state }) => state === 'waiting'))

/** False when the list could not be read: then it is not written over */
let canKeep = false
let writing = Promise.resolve()
export function keepList() {
  if (!canKeep) { return }
  const { items, playlists, songs } = offline
  const list = JSON.stringify({ items, playlists, songs })
  writing = writing.then(() => ask('offlineList', { list })).catch(error => console.error('The list of the saved videos was not kept', error))
}

export const ready = (async () => {
  const { list, sizes, films, network } = await ask('offlineRead')
  offline.network = network
  if (list) {
    const kept = JSON.parse(list)
    Object.values(kept.items).forEach(item => {
      if (item.state === 'loading') { item.state = 'waiting' }
      if (item.captionsState === 'waiting') { item.captionsState = undefined }
      // Its name in the versions before 0.1.46
      if (item.voiceState === 'russian') { item.voiceState = 'same' }
    })
    Object.assign(offline, kept)
  }
  canKeep = true
  const orphans = findOrphans(Object.keys(sizes), items.value)
  if (orphans.length > 0) { await ask('offlineRemove', { files: orphans }) }
  // Those that the app did not finish the last time
  items.value.filter(({ kind, state }) => kind === 'video' && state === 'done').forEach(item => {
    if (films.includes(item.id)) { offline.films[item.id] = 100 } else { makeFilm(item) }
  })
})().catch(error => console.error('The saved videos could not be read', error))

/** After the settings are there */
export async function startOffline() {
  await ready
  if (!offline.network.online && ['/', '/home'].includes(router.currentRoute.value.path)) { router.replace('/downloads') }
  watch(isAllowed, (allowed) => {
    if (allowed) {
      work()
      items.value.filter(needsVoice).forEach(loadVoice)
    } else {
      stop?.()
    }
  }, { immediate: true })
}
listen('network', network => { offline.network = network })

let isWorking = false
/** Ends the present file @type {(() => void) | null} */
let stop = null
let refusals = 0
let retryTimer

async function work() {
  if (isWorking || offline.isRefused) { return }
  isWorking = true
  let isFirst = true
  for (let item; isAllowed.value && (item = nextItem(items.value));) {
    if (!isFirst) {
      await new Promise(resolve => setTimeout(resolve, PAUSE))
      // Taken away or changed meanwhile
      item = isAllowed.value && nextItem(items.value)
      if (!item) { break }
    }
    isFirst = false
    await save(item)
    if (offline.isRefused) { break }
  }
  isWorking = false
  endNotice()
}

/** @param {Item} item */
async function save(item) {
  let isStopped = false
  let abort = () => {}
  stop = () => {
    isStopped = true
    abort()
  }
  const tell = () => send('saving', { title: i18n.global.t('App.Downloading'), text: item.title, progress: Math.round(offline.progress * 100) })

  item.state = 'loading'
  offline.progress = 0
  tell()
  try {
    await ask('offlineRemove', { files: filesOf(item) })
    const saved = await loadItem(item, item.tries ? null : getOffered(item.id), {
      onProgress: (part) => {
        const isNews = Math.round(part * 100) !== Math.round(offline.progress * 100)
        offline.progress = part
        if (isNews) { tell() }
      },
      onStart: (abortLoading) => {
        abort = abortLoading
        if (isStopped) { abort() }
      }
    })
    if (isStopped) { throw new Error('Stopped') }
    Object.assign(item, saved, { state: 'done', error: undefined, tries: undefined })
    refusals = 0
    if (item.kind === 'video') { makeFilm(item) }
    if (needsVoice(item)) { loadVoice(item) }
  } catch (error) {
    item.state = 'waiting'
    await ask('offlineRemove', { files: filesOf(item) }).catch(() => {})
    if (!isStopped) { handleError(item, error) }
  } finally {
    stop = null
    keepList()
  }
}

/** @param {Item} item @param {Error} error */
function handleError(item, error) {
  console.error('Not saved', item.id, error)
  if (error instanceof SourceError && error.isBlocked) {
    offline.isRefused = true
    if (refusals < REFUSED_WAITS.length) { retryTimer = setTimeout(retry, REFUSED_WAITS[refusals++]) }
    return
  }
  item.tries = (item.tries ?? 0) + 1
  if (error instanceof SourceError || item.tries >= TRIES) { Object.assign(item, { state: 'failed', error: error.message }) }
}

/** ISO 639-2, a file has no other names for them */
const TRACK_LANGUAGES = { ru: 'rus', en: 'eng', kk: 'kaz' }

let films = 0
/** The file for other players, with the track of the voice when there is a voice: Film.kt, Dubbing.kt @param {Item} item */
async function makeFilm(item) {
  films++
  offline.films[item.id] = 0
  tellFilm(item)
  const isReady = await ask('offlineFilm', { video: item.id, seconds: item.duration, language: TRACK_LANGUAGES[voiceLanguageOf(item)] }).catch(error => console.error('No file for other players', item.id, error))
  offline.films[item.id] = isReady ? 100 : -1
  films--
  endNotice()
}

/** The track takes minutes, and without the notice Android may stop the app meanwhile @param {Item} item */
function tellFilm(item) {
  // A download has the notice for itself
  if (!isWorking && item.extras?.includes('voice')) { send('saving', { title: i18n.global.t('App.Making voice track'), text: item.title, progress: offline.films[item.id] }) }
}

listen('film', ({ video, percent }) => {
  offline.films[video] = percent
  const item = getSaved('video', video)
  if (item) { tellFilm(item) }
})

function endNotice() {
  if (!isWorking && films === 0) { send('saving', {}) }
}

/** The videos whose voice is on its way @type {Set<string>} */
const voices = new Set()

/** Asks only Yandex, and gives it the sound from the phone when the translation has to be made @param {Item} item */
async function loadVoice(item) {
  if (voices.has(item.id)) { return }
  voices.add(item.id)
  const { t } = i18n.global
  // Removed or loaded anew meanwhile
  const isThere = () => getSaved('video', item.id) === item
  item.voiceState = 'waiting'
  keepList()
  try {
    const result = await fetchVoice(item, {
      translate: translateVideo,
      order: (order) => orderTranslation({
        ...order,
        texts: { title: item.title, ready: t('App.Translation ready'), failed: t('App.Translation failed'), waiting: t('App.Translation waiting') }
      }),
      getSound: async () => new Uint8Array(await (await fetch(ADDRESS + fileOf(item, 'sound'))).arrayBuffer()),
      keep: async (url, isLive) => {
        if (!isThere()) { return }
        await ask('offlineLoad', { file: fileOf(item, 'voice'), url })
        if (!isThere()) { return }
        item.extras = [...new Set([...item.extras ?? [], 'voice'])]
        item.isVoiceLive = isLive
        keepList()
        makeFilm(item)
      }
    })
    item.voiceState = result === 'ready' ? undefined : result
  } catch (error) {
    console.error('No voice-over for a saved video', item.id, error)
    // Without a network it goes on later
    item.voiceState = isAllowed.value ? 'failed' : 'waiting'
  }
  voices.delete(item.id)
  keepList()
}

/** The language of the voice for the next video */
export const getWantedVoice = () => getVoiceLanguage(store.getters.getVoiceOverLanguage, i18n.global.locale.value)

/** For a video that was saved without it @param {Item} item */
export function addVoice(item) {
  item.voiceTo = getWantedVoice()
  item.voice = item.voice === 'yandex' || item.voiceTo !== LIVE_VOICE ? 'yandex' : 'live'
  item.voiceState = 'waiting'
  keepList()
  if (isAllowed.value) { loadVoice(item) }
}

/** For a video that was saved without them. Asks YouTube once for the page of the video @param {Item} item */
export async function addCaptions(item) {
  item.captionsState = 'waiting'
  let state = 'failed'
  try {
    state = await loadCaptions(item, (await getSource(item.id)).info)
  } catch (error) {
    console.error('No subtitles for a saved video', item.id, error)
  }
  // Removed meanwhile
  if (getSaved('video', item.id) !== item) { return ask('offlineRemove', { files: [fileOf(item, 'captions')] }) }
  item.captionsState = state
  if (!['none', 'failed'].includes(state)) {
    item.extras = [...new Set([...item.extras ?? [], 'captions'])]
    makeFilm(item)
  }
  keepList()
}

/** @param {Item} item @returns {Promise<{ url: string, label: string, language: string, mimeType: string }[]>} for the player */
export async function captionsOf(item) {
  if (!item.extras?.includes('captions')) { return [] }
  try {
    /** @type {import('./captions').Captions[]} */
    const kept = await (await fetch(ADDRESS + fileOf(item, 'captions'))).json()
    return kept.map(({ label, language, cues }) => ({ url: `data:text/vtt;charset=utf-8,${encodeURIComponent(toVtt(cues))}`, label, language, mimeType: 'text/vtt' }))
  } catch (error) {
    console.error('The subtitles could not be read', item.id, error)
    return []
  }
}

function retry() {
  clearTimeout(retryTimer)
  offline.isRefused = false
  work()
}

/** @param {Omit<Item, 'state'>} item */
export function saveItem(item) {
  offline.items[keyOf(item)] = { ...item, state: 'waiting' }
  keepList()
  work()
}

/** @param {Item} item */
export function retryItem(item) {
  Object.assign(item, { state: 'waiting', error: undefined, tries: undefined })
  keepList()
  retry()
}

/** @param {Item} item */
export function removeItem(item) {
  delete offline.items[keyOf(item)]
  keepList()
  // The one that is loading removes its files itself
  if (item.state === 'loading') { stop?.() } else { ask('offlineRemove', { files: filesOf(item) }).catch(error => console.error(error)) }
}

/** After every change of a playlist: loads the songs that are missing, and removes those that no list needs */
export function updateSongs() {
  const wanted = wantedSongs(Object.values(offline.playlists))
  items.value.filter(({ kind, id }) => kind === 'song' && !wanted.has(id)).forEach(removeItem)
  for (const { videoId, title, artist, picture } of wanted.values()) {
    const item = { id: videoId, kind: 'song', title, author: artist, picture }
    offline.items[keyOf(item)] ??= { ...item, state: 'waiting' }
  }
  keepList()
  work()
}

/** @param {'video' | 'song'} kind @param {string} id @returns {Item | undefined} */
export const getItem = (kind, id) => offline.items[keyOf({ kind, id })]
/** @param {'video' | 'song'} kind @param {string} id @returns {Item | undefined} only when all of it is here */
export const getSaved = (kind, id) => getItem(kind, id)?.state === 'done' ? getItem(kind, id) : undefined

/** @param {Item} item @param {'picture' | 'author' | 'voice'} part @returns {string} empty when it was not kept */
export const addressOf = (item, part) => item.extras?.includes(part) ? ADDRESS + fileOf(item, part) : ''

/** @param {Item} item */
export function manifestOf(item) {
  const tracks = item.tracks.map(track => ({ ...track, address: ADDRESS + fileOf(item, track.mimeType.startsWith('audio') ? 'sound' : 'video') }))
  return `data:application/dash+xml;charset=UTF-8,${encodeURIComponent(savedList(item.duration, tracks))}`
}
