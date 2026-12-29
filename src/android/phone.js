/** What the pages need on a phone, for App.vue */

import { watchEffect } from 'vue'
import { loadShort } from '../renderer/helpers/api/load-short'
import { prepareFirstShort } from '../renderer/helpers/api/shorts'
import { getAccountFeed } from '../renderer/helpers/api/shorts-feed'
import store from '../renderer/store/index'
import { listen, send } from './bridge'
import { isVideoOpen, pageRoute } from './navigation'
import { checkPlaylists } from './music/playlists'
import { startOffline } from './offline/offline'
import { isMusicShown, music } from './music/player'
import './phone.css'
import './sheets'

export { pageLocation, pageRoute } from './navigation'
export { default as WatchLayer } from './WatchLayer.vue'
export { default as CastSheet } from './CastSheet.vue'
export { default as MusicPlayer } from './music/MusicPlayer.vue'

/** The first page comes first */
const SHORTS_DELAY = 3000

/** After the settings and the account are there */
export async function startSaving() {
  await startOffline()
  await checkPlaylists()
}

/** One request more at each start, and the Shorts open at once */
export function prepareShorts() {
  setTimeout(async () => {
    const askAccount = await getAccountFeed()
    const isBusy = isVideoOpen.value || pageRoute.path.startsWith('/shorts')
    if (!isBusy && store.getters.getBackendPreference === 'local') { prepareFirstShort(store.getters.getHistoryCacheById, loadShort, store.getters.getChannelsHiddenIdSet, askAccount) }
  }, SHORTS_DELAY)
}

// A tall short fills the screen. The size of a video is not known to CSS
document.addEventListener('loadedmetadata', ({ target }) => {
  target.classList.toggle('tall', target.videoHeight > target.videoWidth * 1.5)
}, true)

const SHORT = '.ftVideoPlayer.short video.player'
let isAppShown = true

// A short stops when the phone is locked, a long video and music go on
listen('shown', (isShown) => {
  isAppShown = isShown
  if (!isShown) { document.querySelector(SHORT)?.pause() }
})

// One that was still loading then would start by itself. The play button of the lock screen goes on from a later second
document.addEventListener('play', ({ target }) => {
  if (!isAppShown && target.matches(SHORT) && target.currentTime < 0.5) { target.pause() }
}, true)

const isDark = (element) => getComputedStyle(element).getPropertyValue('--menu-color').trim() !== '#fff'

// The icons of the status bar are white above a video
watchEffect(() => {
  const isAboveVideo = isVideoOpen.value || pageRoute.path.startsWith('/shorts') || (music.isOpen && isMusicShown.value)
  document.documentElement.classList.toggle('aboveVideo', isAboveVideo)
  document.documentElement.classList.toggle('shortsPage', !isVideoOpen.value && pageRoute.path.startsWith('/shorts'))
  send('bars', { darkIcons: !isAboveVideo && !isDark(document.body) })
}, { flush: 'post' })

// After a change of the theme
new MutationObserver(() => send('bars', { darkIcons: !document.documentElement.classList.contains('aboveVideo') && !isDark(document.body) }))
  .observe(document.body, { attributeFilter: ['class', 'data-system-theme'] })
