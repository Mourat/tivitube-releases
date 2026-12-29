import { nativeTheme, WebContentsView } from 'electron'
import { readFileSync, writeFileSync } from 'fs'
import path from 'path'

import packageDetails from '../../package.json'
import { getUpdate, onUpdate, restartToUpdate } from './updater'

/** Height of the tab strip in CSS pixels, the same number is in static/tabs/tabs.css */
const STRIP_HEIGHT = 40
const STATIC_DIRECTORY = process.env.NODE_ENV === 'development'
  ? path.join(__dirname, '../../static/tabs')
  : path.join(__dirname, 'static/tabs')
const PRELOAD_DIRECTORY = process.env.NODE_ENV === 'development' ? path.join(__dirname, '../../dist') : __dirname

/**
 * @typedef {object} Tab
 * @property {number} id
 * @property {string} url
 * @property {string} title
 * @property {boolean} restored the tab comes from the last session: its video starts paused
 * @property {WebContentsView | null} view null until the tab is shown for the first time
 * @property {boolean} shown false for a tab opened in the background that nobody looked at yet
 * @property {boolean} playWhenShown its video wanted to start before the tab was shown
 */

/** @type {Map<number, TabWindow>} */
const tabWindows = new Map()
let nextTabId = 1

onUpdate(() => tabWindows.forEach(tabWindow => tabWindow.sendUpdate()))

/** @type {string} */
let sessionFile
let appQuitting = false

/** @returns {{tabs: {url: string, title: string}[], active: number}[]} the windows of the last session */
export function loadTabSession(file) {
  sessionFile = file

  try {
    return parseTabSession(readFileSync(file, 'utf-8'))
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.error('The saved tabs could not be read', error)
    }
    return []
  }
}

/**
 * Drops everything that is not a tab, as a damaged file must not keep the app from starting.
 * @param {string} text
 */
export function parseTabSession(text) {
  const { windows } = JSON.parse(text)

  return windows
    .map(({ tabs, active }) => {
      const valid = tabs.filter(tab => typeof tab?.hash === 'string' && tab.hash.startsWith('#/'))
      return {
        tabs: valid.map(({ hash, title }) => ({ hash, title: typeof title === 'string' ? title : '' })),
        active: Number.isInteger(active) ? Math.min(Math.max(active, 0), valid.length - 1) : 0
      }
    })
    .filter(({ tabs }) => tabs.length > 0)
}

let saveTimer = null

function saveSoon() {
  if (!appQuitting) {
    clearTimeout(saveTimer)
    saveTimer = setTimeout(saveTabSession, 500)
  }
}

function saveTabSession() {
  clearTimeout(saveTimer)

  const windows = [...tabWindows.values()].map(tabWindow => tabWindow.serialize())
  if (windows.length === 0) { return }

  try {
    writeFileSync(sessionFile, JSON.stringify({ windows }))
  } catch (error) {
    console.error('The open tabs could not be saved', error)
  }
}

/** Keeps the tabs of all windows, as the windows are closed one by one after this */
export function freezeTabSession() {
  if (!appQuitting) {
    saveTabSession()
    appQuitting = true
  }
}

export function unfreezeTabSession() {
  appQuitting = false
}

/**
 * @param {import('electron').BrowserWindow | undefined | null} window
 * @returns {TabWindow | undefined}
 */
export function getTabs(window) {
  return window ? tabWindows.get(window.id) : undefined
}

/**
 * The page the user sees in this window
 * @param {import('electron').BrowserWindow | undefined | null} window
 */
export function pageContents(window) {
  return getTabs(window)?.activeTab?.view?.webContents
}

/** The pages of all tabs that are loaded */
export function allPageContents() {
  return [...tabWindows.values()].flatMap(({ tabs }) => tabs.filter(tab => tab.view).map(tab => tab.view.webContents))
}

/**
 * @param {import('electron').WebContents} webContents
 * @param {'play' | 'pause'} action
 */
function runOnVideo(webContents, action) {
  // The page may be closing or loading another one
  webContents.executeJavaScript(`document.querySelector('video')?.${action}()`).catch(() => {})
}

/**
 * @param {import('electron').WebContents} webContents
 * @returns {TabWindow | undefined}
 */
export function tabsOfPage(webContents) {
  return [...tabWindows.values()].find(({ tabs }) => tabs.some(tab => tab.view?.webContents === webContents))
}

/** The window is a strip of tabs with the page of the active tab under it, like in a browser. */
export class TabWindow {
  /** @type {Tab[]} */
  tabs = []
  /** @type {Tab | null} */
  activeTab = null
  /** @type {{hash: string, title: string}[]} */
  #closedTabs = []
  #fullScreenPage = false

  /**
   * @param {import('electron').BrowserWindow} window
   * @param {object} options
   * @param {string} options.homeUrl
   * @param {(tab: Tab) => void} options.onPageCreated
   */
  constructor(window, { homeUrl, onPageCreated }) {
    this.window = window
    this.homeUrl = homeUrl
    this.onPageCreated = onPageCreated
    tabWindows.set(window.id, this)

    window.webContents.ipc.on('tabs-action', (_, action, tabId, value) => this.#handleAction(action, tabId, value))
    window.webContents.on('did-finish-load', () => {
      this.#sendState()
      this.sendUpdate()
    })
    window.on('resize', () => this.#layout())
    window.on('enter-full-screen', () => this.#layout())
    window.on('leave-full-screen', () => this.#layout())
    window.on('focus', () => this.activeTab?.view?.webContents.focus())

    window.once('close', () => {
      // The tabs of the last window come back at the next start, those of the others are done
      if (tabWindows.size === 1) { freezeTabSession() }
    })
    window.once('closed', () => {
      tabWindows.delete(window.id)
      this.tabs.forEach(tab => tab.view?.webContents?.close({ waitForBeforeUnload: false }))
      saveSoon()
    })

    window.loadFile(path.join(STATIC_DIRECTORY, 'tabs.html'))
  }

  static windowOptions() {
    return {
      titleBarStyle: 'hidden',
      ...process.platform === 'darwin'
        ? { trafficLightPosition: { x: 12, y: 13 } }
        : { titleBarOverlay: TabWindow.#overlayColors() }
    }
  }

  static stripPreload() {
    return path.join(PRELOAD_DIRECTORY, 'tabsPreload.js')
  }

  static #overlayColors() {
    return nativeTheme.shouldUseDarkColors
      ? { color: '#1f1f1f', symbolColor: '#f1f1f1', height: STRIP_HEIGHT }
      : { color: '#e8eaed', symbolColor: '#0f0f0f', height: STRIP_HEIGHT }
  }

  static updateTheme() {
    if (process.platform !== 'darwin') {
      tabWindows.forEach(({ window }) => window.setTitleBarOverlay(TabWindow.#overlayColors()))
    }
  }

  /**
   * @param {object} options
   * @param {string} [options.url]
   * @param {string} [options.title]
   * @param {boolean} [options.background] do not switch to the tab
   * @param {boolean} [options.restored]
   * @param {number} [options.index]
   */
  open({ url = this.homeUrl, title = '', background = false, restored = false, index } = {}) {
    /** @type {Tab} */
    const tab = { id: nextTabId++, url, title, restored, view: null, shown: false, playWhenShown: false }

    // Like in Chrome: next to the tab it was opened from
    index ??= this.activeTab && url !== this.homeUrl ? this.tabs.indexOf(this.activeTab) + 1 : this.tabs.length
    this.tabs.splice(index, 0, tab)

    if (background) {
      if (!restored) { this.#createView(tab) }
      this.#changed()
    } else {
      this.activate(tab)
    }

    return tab
  }

  /** @param {Tab | undefined} tab */
  activate(tab) {
    if (!tab) { return }

    if (!tab.view) { this.#createView(tab) }

    // Adding it again brings it to the front
    this.window.contentView.addChildView(tab.view)
    const previous = this.activeTab
    this.activeTab = tab
    this.#layout()
    if (previous?.view && previous !== tab) { previous.view.setVisible(false) }
    tab.view.setVisible(true)
    tab.view.webContents.focus()
    if (!tab.shown) {
      tab.shown = true
      tab.view.webContents.setAudioMuted(false)
      if (tab.playWhenShown) { runOnVideo(tab.view.webContents, 'play') }
    }
    this.#changed()
  }

  /** @param {number} step */
  activateNext(step) {
    const index = this.tabs.indexOf(this.activeTab) + step
    this.activate(this.tabs.at(index % this.tabs.length))
  }

  /** @param {number} number 1-8, or 9 for the last tab */
  activateNumber(number) {
    this.activate(number === 9 ? this.tabs.at(-1) : this.tabs[number - 1])
  }

  /** @param {Tab | null} tab */
  close(tab = this.activeTab) {
    const index = this.tabs.indexOf(tab)
    if (index === -1) { return }

    if (this.tabs.length === 1) {
      this.window.close()
      return
    }

    this.#closedTabs.push({ hash: new URL(tab.url).hash, title: tab.title })
    this.tabs.splice(index, 1)

    if (tab === this.activeTab) {
      this.activeTab = null
      this.activate(this.tabs[Math.min(index, this.tabs.length - 1)])
    } else {
      this.#changed()
    }

    if (tab.view) {
      this.window.contentView.removeChildView(tab.view)
      // beforeunload saves how far the video was watched
      tab.view.webContents.close({ waitForBeforeUnload: true })
    }
  }

  reopenClosed() {
    const closed = this.#closedTabs.pop()
    if (closed) {
      this.open({ url: this.#urlWithHash(closed.hash), title: closed.title, restored: true })
    }
  }

  serialize() {
    return {
      tabs: this.tabs.map(({ url, title }) => ({ hash: new URL(url).hash || '#/', title })),
      active: this.tabs.indexOf(this.activeTab)
    }
  }

  /** @param {ReturnType<typeof loadTabSession>[number]} session */
  restore({ tabs, active }) {
    tabs.forEach(({ hash, title }, index) => {
      this.open({ url: this.#urlWithHash(hash), title, restored: true, background: true, index })
    })
    this.activate(this.tabs[active])
  }

  /** @param {string} hash */
  #urlWithHash(hash) {
    const url = new URL(this.homeUrl)
    url.hash = hash
    return url.toString()
  }

  /** @param {Tab} tab */
  #createView(tab) {
    const view = new WebContentsView({
      webPreferences: {
        webSecurity: false,
        backgroundThrottling: false,
        additionalArguments: tab.restored ? ['--restored-tab'] : []
      }
    })
    tab.view = view
    view.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#0f0f0f' : '#ffffff')

    const { webContents } = view
    webContents.on('page-title-updated', (_, title) => {
      tab.title = title.replace(new RegExp(` - ${packageDetails.displayName}$`), '')
      this.#changed()
    })
    webContents.on('did-navigate-in-page', (_, url, isMainFrame) => {
      if (isMainFrame) {
        tab.url = url
        this.#changed()
      }
    })
    webContents.on('audio-state-changed', () => this.#sendState())
    webContents.on('enter-html-full-screen', () => this.#setFullScreenPage(true))
    webContents.on('leave-html-full-screen', () => this.#setFullScreenPage(false))
    webContents.on('render-process-gone', (_, { reason }) => {
      if (reason !== 'clean-exit' && this.tabs.includes(tab)) { webContents.reload() }
    })

    webContents.on('media-started-playing', () => this.#onVideoStarted(tab))
    // A tab in the background must not be heard in the moment before its video is paused
    webContents.setAudioMuted(true)

    this.onPageCreated(tab)
    webContents.loadURL(tab.url)
  }

  /**
   * After picture-in-picture: the window may be behind others, and another tab may be open
   * @param {import('electron').WebContents} webContents
   */
  comeBack(webContents) {
    const tab = this.tabs.find(({ view }) => view?.webContents === webContents)
    if (this.window.isMinimized()) { this.window.restore() }
    this.window.show()
    this.window.moveTop()
    this.window.focus()
    if (tab !== this.activeTab) { this.activate(tab) }
  }

  /**
   * Only one video plays at a time. A tab opened in the background waits until it is shown.
   * @param {Tab} tab
   */
  async #onVideoStarted(tab) {
    const { webContents } = tab.view
    if (tab.shown) {
      // A preview without sound disturbs nobody
      const isSilent = await webContents.executeJavaScript(
        "[...document.querySelectorAll('video')].every(video => video.paused || (video.muted && video.matches('.videoPreview')))"
      ).catch(() => true)
      if (isSilent) { return }
      allPageContents().filter(page => page !== webContents).forEach(page => runOnVideo(page, 'pause'))
    } else {
      tab.playWhenShown = true
      runOnVideo(webContents, 'pause')
    }
  }

  /** @param {boolean} fullScreen */
  #setFullScreenPage(fullScreen) {
    this.#fullScreenPage = fullScreen
    this.#layout()
  }

  isPageFullScreen() {
    return this.#fullScreenPage
  }

  #layout() {
    if (this.window.isDestroyed()) { return }

    const [width, height] = this.window.getContentSize()
    const top = this.#fullScreenPage ? 0 : STRIP_HEIGHT
    this.activeTab?.view?.setBounds({ x: 0, y: top, width, height: Math.max(height - top, 0) })
  }

  #handleAction(action, tabId, value) {
    const tab = this.tabs.find(({ id }) => id === tabId)

    switch (action) {
      case 'update':
        restartToUpdate()
        break
      case 'new':
        this.open()
        break
      case 'activate':
        this.activate(tab)
        break
      case 'close':
        if (tab) { this.close(tab) }
        break
      case 'reload':
        // A tab from the last session that was not shown yet loads when it is
        if (tab?.view) { tab.view.webContents.reload() } else { this.activate(tab) }
        break
      case 'back':
      case 'forward':
        if (tab?.view) {
          const { webContents } = tab.view
          if (action === 'back') { webContents.navigationHistory.goBack() } else { webContents.navigationHistory.goForward() }
          webContents.focus()
        }
        break
      case 'mute':
        if (tab?.view) {
          tab.view.webContents.setAudioMuted(!tab.view.webContents.isAudioMuted())
          this.#sendState()
        }
        break
      case 'move':
        if (tab && Number.isInteger(value)) {
          this.tabs.splice(this.tabs.indexOf(tab), 1)
          this.tabs.splice(value, 0, tab)
          this.#changed()
        }
        break
    }
  }

  sendUpdate() {
    const update = getUpdate()
    if (update) { this.window.webContents.send('tabs-update', update.version, !!update.installing) }
  }

  #changed() {
    this.window.setTitle(this.activeTab?.title || packageDetails.displayName)
    this.#sendState()
    saveSoon()
  }

  #sendState() {
    if (this.window.isDestroyed()) { return }

    this.window.webContents.send('tabs-state', this.tabs.map(tab => {
      const webContents = tab.view?.webContents
      return {
        id: tab.id,
        title: tab.title || packageDetails.displayName,
        active: tab === this.activeTab,
        muted: tab.shown && (webContents?.isAudioMuted() ?? false),
        audible: webContents?.isCurrentlyAudible() ?? false,
        canGoBack: webContents?.navigationHistory.canGoBack() ?? false,
        canGoForward: webContents?.navigationHistory.canGoForward() ?? false
      }
    }))
  }
}
