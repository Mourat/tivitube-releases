import { contextBridge, ipcRenderer } from 'electron/renderer'

contextBridge.exposeInMainWorld('tabs', {
  platform: process.platform,
  locale: navigator.language,
  /** @param {(tabs: object[]) => void} listener */
  onState: (listener) => ipcRenderer.on('tabs-state', (_, tabs) => listener(tabs)),
  /** @param {(version: string) => void} listener */
  onUpdate: (listener) => ipcRenderer.on('tabs-update', (_, version, installing) => listener(version, installing)),
  action: (action, tabId, value) => ipcRenderer.send('tabs-action', action, tabId, value)
})
