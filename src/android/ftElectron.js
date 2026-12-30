/** The same functions as src/preload/interface.js gives the pages on a computer. This file runs before the pages. */

import './decoders'
import './media'
import { ask, listen, send } from './bridge'
import { findRelease } from './update'
import * as account from '../main/account'
import * as yandex from '../main/yandex'

const nothing = () => {}

let startsPaused = false

/** @type {{url: string, version: string} | null} */
let update = null
let openUrl = nothing
/** The code of YouTube's token script, read once */
let tokenScript = null

window.ftElectron = {
  /** After a TV the phone waits for the person */
  startPausedOnce: () => { startsPaused = true },
  takeStartPaused: () => {
    const result = startsPaused
    startsPaused = false
    return result
  },
  getSystemLocale: async () => navigator.language,
  isWaylandPlatform: async () => false,
  // There is only one window
  openInNewWindow: (path, query) => { location.hash = `#${path}${query ? `?${new URLSearchParams(query)}` : ''}` },

  startPowerSaveBlocker: () => send('awake', { on: true }),
  stopPowerSaveBlocker: () => send('awake', { on: false }),

  requestPiP: nothing,
  leftPictureInPicture: nothing,
  requestFullscreen: nothing,

  playerCacheGet: async (key) => (await (await caches.open('player')).match(cacheAddress(key)))?.arrayBuffer(),
  playerCacheSet: async (key, value) => {
    // Only the newest player of YouTube is of use
    await caches.delete('player')
    await (await caches.open('player')).put(cacheAddress(key), new Response(value))
  },

  generatePoToken: async (videoId, context, initialAttestationData, ytConfig) => {
    tokenScript ??= (await (await fetch('botGuardScript.js')).text()).replace(/export\{(\w+) as default\};?/, ';window.makeToken=$1;')
    return await ask('token', {
      script: `(async()=>{const answer=(data)=>tivitubeToken.postMessage(JSON.stringify(data));try{${tokenScript}
        answer({token:await window.makeToken("${videoId}",${context},${initialAttestationData},${ytConfig})})}catch(error){answer({error:String(error)})}})()`
    })
  },

  /** Fails when there was no generatePoToken() before */
  mintPoToken: (video) => ask('mint', { video }),

  getAccount: async () => account.getAccountState(),
  startSignIn: account.startSignIn,
  cancelSignIn: account.cancelSignIn,
  signOut: account.signOut,
  handleAccountChanged: account.onAccountChange,
  accountRequest: account.accountRequest,
  reportWatched: (...details) => { account.reportWatched(...details).catch(error => console.error('The history was not updated', error)) },

  getYandexAccount: async () => yandex.getYandexState(),
  startYandexSignIn: yandex.startYandexSignIn,
  createYandexSignInLink: yandex.createSignInLink,
  finishYandexSignIn: yandex.finishYandexSignIn,
  signOutOfYandex: async () => yandex.signOutOfYandex(),
  translateVideo: yandex.translateVideo,
  orderTranslation: yandex.orderTranslation,
  getTranslationOrder: async (videoId) => yandex.getTranslationOrder(videoId),

  checkForUpdate: async () => {
    update = await findRelease()
    return update?.version ?? null
  },
  installUpdate: () => ask('update', { url: update.url }),

  relaunch: () => location.reload(),
  getNavigationHistory: async () => [],

  handleOpenUrl: (handler) => {
    openUrl = handler
    send('ready')
  }
}

// What a phone has no use for: windows, the proxy, zoom, an external player, and the messages between windows
for (const name of [
  'enableProxy', 'disableProxy', 'setInvidiousAuthorization', 'clearInvidiousAuthorization', 'setZoomFactor', 'openInExternalPlayer',
  'handleOpenInExternalPlayerResult', 'handleChangeView', 'handleUpdateSearchInputText', 'handleSyncSettings', 'handleSyncHistory',
  'handleSyncSearchHistory', 'handleSyncProfiles', 'handleSyncPlaylists', 'handleSyncSubscriptionCache'
]) { window.ftElectron[name] = nothing }

yandex.translationEvents.onEnd = ({ texts }, isReady) => window.dispatchEvent(new CustomEvent('translated', { detail: `${isReady ? texts.ready : texts.failed}: ${texts.title}` }))

/** @param {string} key */
const cacheAddress = (key) => new URL(`player-cache/${encodeURIComponent(key)}`, location.href).toString()

listen('address', url => openUrl(url))
