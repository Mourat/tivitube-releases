import { ipcRenderer, webFrame } from 'electron/renderer'
import { IpcChannels } from '../constants.js'

/**
 * Linux fix for dynamically updating theme preference, this works on
 * all systems running the electron app.
 */
ipcRenderer.on(IpcChannels.NATIVE_THEME_UPDATE, (_, shouldUseDarkColors) => {
  document.body.dataset.systemTheme = shouldUseDarkColors ? 'dark' : 'light'
})

let currentUpdateSearchInputTextListener

let startPaused = process.argv.includes('--restored-tab')

export default {
  /**
   * True once for a tab from the last session, so that its video does not start by itself
   * @returns {boolean}
   */
  takeStartPaused: () => {
    const result = startPaused
    startPaused = false
    return result
  },

  /**
   * @returns {Promise<string>}
   */
  getSystemLocale: () => {
    return ipcRenderer.invoke(IpcChannels.GET_SYSTEM_LOCALE)
  },

  /**
   * @returns {Promise<boolean>}
   */
  isWaylandPlatform: () => {
    return ipcRenderer.invoke(IpcChannels.IS_WAYLAND_PLATFORM)
  },

  /**
   * @param {string} path
   * @param {Record<string, string> | null | undefined} query
   * @param {string | null | undefined} searchQueryText
   */
  openInNewWindow: (path, query, searchQueryText) => {
    ipcRenderer.send(IpcChannels.CREATE_NEW_WINDOW, path, query, searchQueryText)
  },

  /**
   * @param {string} url
   */
  enableProxy: (url) => {
    ipcRenderer.send(IpcChannels.ENABLE_PROXY, url)
  },

  disableProxy: () => {
    ipcRenderer.send(IpcChannels.DISABLE_PROXY)
  },

  /**
   * @param {string} authorization
   * @param {string} url
   */
  setInvidiousAuthorization: (authorization, url) => {
    ipcRenderer.send(IpcChannels.SET_INVIDIOUS_AUTHORIZATION, authorization, url)
  },

  clearInvidiousAuthorization: () => {
    ipcRenderer.send(IpcChannels.SET_INVIDIOUS_AUTHORIZATION, null)
  },

  startPowerSaveBlocker: () => {
    ipcRenderer.send(IpcChannels.START_POWER_SAVE_BLOCKER)
  },

  stopPowerSaveBlocker: () => {
    ipcRenderer.send(IpcChannels.STOP_POWER_SAVE_BLOCKER)
  },

  /**
   * @returns {Promise<boolean>}
   */
  getReplaceHttpCache: () => {
    return ipcRenderer.invoke(IpcChannels.GET_REPLACE_HTTP_CACHE)
  },

  /**
   * @returns {Promise<boolean>}
   */
  getDisableHardwareAcceleration: () => {
    return ipcRenderer.invoke(IpcChannels.GET_DISABLE_HARDWARE_ACCELERATION)
  },

  toggleReplaceHttpCache: () => {
    ipcRenderer.send(IpcChannels.TOGGLE_REPLACE_HTTP_CACHE)
  },

  toggleDisableHardwareAcceleration: () => {
    ipcRenderer.send(IpcChannels.TOGGLE_DISABLE_HARDWARE_ACCELERATION)
  },

  // Allows programmatic toggling of picture-in-picture mode without accompanying user interaction.
  // See: https://developer.mozilla.org/en-US/docs/Web/Security/User_activation#transient_activation
  requestPiP: () => {
    webFrame.executeJavaScript('document.querySelector("video.player")?.ui.getControls().togglePiP()', true).catch()
  },

  /** @param {boolean} playing */
  leftPictureInPicture: (playing) => ipcRenderer.send(IpcChannels.LEFT_PICTURE_IN_PICTURE, playing),

  // Allows programmatic toggling of fullscreen without accompanying user interaction.
  // See: https://developer.mozilla.org/en-US/docs/Web/Security/User_activation#transient_activation
  requestFullscreen: () => {
    webFrame.executeJavaScript('document.querySelector("video.player")?.ui.getControls().toggleFullScreen()', true).catch()
  },

  /**
   * @param {string} key
   * @returns {Promise<ArrayBuffer>}
   */
  playerCacheGet: (key) => {
    return ipcRenderer.invoke(IpcChannels.PLAYER_CACHE_GET, key)
  },

  /**
   * @param {string} key
   * @param {ArrayBuffer} value
   */
  playerCacheSet: async (key, value) => {
    await ipcRenderer.invoke(IpcChannels.PLAYER_CACHE_SET, key, value)
  },

  /**
   * @param {string} videoId
   * @param {string} context
   * @param {string} initialAttestationData
   * @param {string} ytConfig
   * @returns {Promise<string>}
   */
  generatePoToken: (videoId, context, initialAttestationData, ytConfig) => {
    return ipcRenderer.invoke(IpcChannels.GENERATE_PO_TOKEN, videoId, context, initialAttestationData, ytConfig)
  },

  /** @returns {Promise<{signedIn: boolean, name?: string, photo?: string}>} */
  getAccount: () => ipcRenderer.invoke(IpcChannels.ACCOUNT_GET),

  /** @returns {Promise<{code: string, url: string}>} */
  startSignIn: () => ipcRenderer.invoke(IpcChannels.ACCOUNT_SIGN_IN),

  cancelSignIn: () => ipcRenderer.send(IpcChannels.ACCOUNT_CANCEL_SIGN_IN),

  signOut: () => ipcRenderer.invoke(IpcChannels.ACCOUNT_SIGN_OUT),

  /** @param {(state: {signedIn: boolean, name?: string, photo?: string, error?: string}) => void} handler */
  handleAccountChanged: (handler) => {
    ipcRenderer.on(IpcChannels.ACCOUNT_CHANGED, (_, state) => handler(state))
  },

  /**
   * A request to YouTube as its TV app, with the user's account if there is one
   * @param {string} endpoint
   * @param {object} body
   * @returns {Promise<any>}
   */
  accountRequest: (endpoint, body) => ipcRenderer.invoke(IpcChannels.ACCOUNT_REQUEST, endpoint, body),

  /**
   * @param {string} videoId
   * @param {number} from
   * @param {number} to
   * @param {number} length
   * @param {number} signatureTimestamp
   */
  reportWatched: (videoId, from, to, length, signatureTimestamp) => {
    ipcRenderer.send(IpcChannels.ACCOUNT_WATCHED, videoId, from, to, length, signatureTimestamp)
  },

  /** @returns {Promise<{signedIn: boolean, login: string}>} */
  getYandexAccount: () => ipcRenderer.invoke(IpcChannels.YANDEX_GET),

  /** Opens the sign-in page of Yandex in the browser, it ends with a code */
  startYandexSignIn: (ownClientId) => ipcRenderer.invoke(IpcChannels.YANDEX_SIGN_IN, ownClientId),

  /**
   * @param {string} code
   * @returns {Promise<boolean>} false for a wrong code
   */
  finishYandexSignIn: (code) => ipcRenderer.invoke(IpcChannels.YANDEX_CODE, code),

  signOutOfYandex: () => ipcRenderer.invoke(IpcChannels.YANDEX_SIGN_OUT),

  /**
   * @param {string} videoId
   * @param {number} duration
   * @param {boolean} isLive live voices, not a live stream
   * @returns {Promise<import('../main/voice-over-api').Translation>}
   */
  translateVideo: (videoId, duration, isLive) => ipcRenderer.invoke(IpcChannels.YANDEX_TRANSLATE, videoId, duration, isLive),

  /**
   * Answers when the translation is ready. The app shows a notification then, also when this page is closed
   * @param {import('../main/voice-over-orders').Order} order
   * @returns {Promise<boolean>} false: there will be no translation
   */
  orderTranslation: (order) => ipcRenderer.invoke(IpcChannels.YANDEX_ORDER, order),

  /**
   * @param {string} videoId
   * @returns {Promise<'yandex' | 'live' | null>} the voice that was ordered for this video and not heard yet
   */
  getTranslationOrder: (videoId) => ipcRenderer.invoke(IpcChannels.YANDEX_GET_ORDER, videoId),

  /** @returns {Promise<string | null>} the newer version, already downloaded */
  checkForUpdate: () => ipcRenderer.invoke(IpcChannels.UPDATE_CHECK),

  /** Restarts the app. Comes back only when the update was not installed */
  installUpdate: () => ipcRenderer.invoke(IpcChannels.UPDATE_INSTALL),

  chooseDefaultFolder: () => {
    ipcRenderer.send(IpcChannels.CHOOSE_DEFAULT_FOLDER)
  },

  /**
   * @param {string} filename
   * @param {ArrayBuffer} contents
   * @returns {Promise<boolean>}
   */
  writeToDefaultFolder: async (filename, contents) => {
    return await ipcRenderer.invoke(IpcChannels.WRITE_TO_DEFAULT_FOLDER, filename, contents)
  },

  /** @param {string} name */
  startDownload: async (name) => await ipcRenderer.invoke(IpcChannels.DOWNLOAD_START, name),

  /**
   * @param {string} id
   * @param {Uint8Array} data
   */
  writeDownload: async (id, data) => await ipcRenderer.invoke(IpcChannels.DOWNLOAD_WRITE, id, data),

  /**
   * @param {string} id
   * @param {boolean} complete
   */
  finishDownload: async (id, complete) => await ipcRenderer.invoke(IpcChannels.DOWNLOAD_FINISH, id, complete),

  /** @param {string} id */
  showDownload: async (id) => await ipcRenderer.invoke(IpcChannels.DOWNLOAD_SHOW, id),

  relaunch: () => {
    ipcRenderer.send(IpcChannels.RELAUNCH_REQUEST)
  },

  /**
   * @param {import('../main/externalPlayer').ExternalPlayerPayload} payload
   */
  openInExternalPlayer: (payload) => {
    // require the user to have interacted with the page recently
    if (navigator.userActivation.isActive) {
      ipcRenderer.send(IpcChannels.OPEN_IN_EXTERNAL_PLAYER, payload)
    }
  },

  /**
   * @param {(
   *   externalPlayer: string,
   *   unsuportedActions: (import('../constants').UnsupportedPlayerAction)[],
   *   isPlaylist: boolean
   * ) => void} handler
   */
  handleOpenInExternalPlayerResult: (handler) => {
    ipcRenderer.on(IpcChannels.OPEN_IN_EXTERNAL_PLAYER_RESULT,
      (event, externalPlayer, unsupportedActions, isPlaylist) => {
        handler(externalPlayer, unsupportedActions, isPlaylist)
      })
  },

  /**
   * @param {number} factor
   */
  setZoomFactor: (factor) => {
    if (typeof factor === 'number' && factor > 0) {
      webFrame.setZoomFactor(factor)
    }
  },

  /**
   * @returns {Promise<{ label: string, value: number, active: boolean }[]>}
   */
  getNavigationHistory: () => {
    return ipcRenderer.invoke(IpcChannels.GET_NAVIGATION_HISTORY)
  },

  /**
   * @param {number} action
   * @param {any} [data]
   */
  dbSettings: (action, data) => {
    return ipcRenderer.invoke(IpcChannels.DB_SETTINGS, data ? { action, data } : { action })
  },

  /**
   * @param {number} action
   * @param {any} [data]
   */
  dbHistory: (action, data) => {
    return ipcRenderer.invoke(IpcChannels.DB_HISTORY, data ? { action, data } : { action })
  },

  /**
   * @param {number} action
   * @param {any} [data]
   */
  dbProfiles: (action, data) => {
    return ipcRenderer.invoke(IpcChannels.DB_PROFILES, data ? { action, data } : { action })
  },

  /**
   * @param {number} action
   * @param {any} [data]
   */
  dbPlaylists: (action, data) => {
    return ipcRenderer.invoke(IpcChannels.DB_PLAYLISTS, data ? { action, data } : { action })
  },

  /**
   * @param {number} action
   * @param {any} [data]
   */
  dbSearchHistory: (action, data) => {
    return ipcRenderer.invoke(IpcChannels.DB_SEARCH_HISTORY, data ? { action, data } : { action })
  },

  /**
   * @param {number} action
   * @param {any} [data]
   */
  dbSubscriptionCache: (action, data) => {
    return ipcRenderer.invoke(IpcChannels.DB_SUBSCRIPTION_CACHE, data ? { action, data } : { action })
  },

  /**
   * @param {(route: string) => void} handler
   */
  handleChangeView: (handler) => {
    ipcRenderer.on(IpcChannels.CHANGE_VIEW, (_, route) => {
      handler(route)
    })
  },

  /**
   * @param {(url: string) => void} handler
   */
  handleOpenUrl: (handler) => {
    ipcRenderer.on(IpcChannels.OPEN_URL, (_, url) => {
      handler(url)
    })
    ipcRenderer.send(IpcChannels.APP_READY)
  },

  /**
   * Pass `null` to clear the handler
   * @param {(text: string) => void | null} handler
   */
  handleUpdateSearchInputText: (handler) => {
    if (currentUpdateSearchInputTextListener) {
      ipcRenderer.off(IpcChannels.UPDATE_SEARCH_INPUT_TEXT, currentUpdateSearchInputTextListener)
      currentUpdateSearchInputTextListener = undefined
    }

    if (handler) {
      currentUpdateSearchInputTextListener = (_, text) => {
        handler(text)
      }

      ipcRenderer.on(IpcChannels.UPDATE_SEARCH_INPUT_TEXT, currentUpdateSearchInputTextListener)
      ipcRenderer.send(IpcChannels.SEARCH_INPUT_HANDLING_READY)
    }
  },

  /**
   * @param {(event: number, data: any) => void} handler
   */
  handleSyncSettings: (handler) => {
    ipcRenderer.on(IpcChannels.SYNC_SETTINGS, (_, { event, data }) => {
      handler(event, data)
    })
  },

  /**
   * @param {(event: number, data: any) => void} handler
   */
  handleSyncHistory: (handler) => {
    ipcRenderer.on(IpcChannels.SYNC_HISTORY, (_, { event, data }) => {
      handler(event, data)
    })
  },

  /**
   * @param {(event: number, data: any) => void} handler
   */
  handleSyncSearchHistory: (handler) => {
    ipcRenderer.on(IpcChannels.SYNC_SEARCH_HISTORY, (_, { event, data }) => {
      handler(event, data)
    })
  },

  /**
   * @param {(event: number, data: any) => void} handler
   */
  handleSyncProfiles: (handler) => {
    ipcRenderer.on(IpcChannels.SYNC_PROFILES, (_, { event, data }) => {
      handler(event, data)
    })
  },

  /**
   * @param {(event: number, data: any) => void} handler
   */
  handleSyncPlaylists: (handler) => {
    ipcRenderer.on(IpcChannels.SYNC_PLAYLISTS, (_, { event, data }) => {
      handler(event, data)
    })
  },

  /**
   * @param {(event: number, data: any) => void} handler
   */
  handleSyncSubscriptionCache: (handler) => {
    ipcRenderer.on(IpcChannels.SYNC_SUBSCRIPTION_CACHE, (_, { event, data }) => {
      handler(event, data)
    })
  }
}
