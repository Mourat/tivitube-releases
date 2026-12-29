import { app } from 'electron'
import cp from 'child_process'
import { readdirSync, readFileSync } from 'fs'

const MONITORS = '/sys/class/drm'

function countMonitors() {
  try {
    return readdirSync(MONITORS).filter(name => {
      // The folder also has the graphics cards, without a status
      try { return readFileSync(`${MONITORS}/${name}/status`, 'utf8').trim() === 'connected' } catch { return false }
    }).length
  } catch {
    return 0
  }
}

/**
 * Wayland does not tell a program where its window is, so the window can not come back to the monitor it was closed on.
 * Through X11 it can. With one monitor there is nothing to win.
 * @param {string} mode `wayland` or `x11`
 * @param {string[]} argv
 * @param {string | undefined} x11Display
 * @param {number} monitors
 */
export function needsX11(mode, argv, x11Display, monitors) {
  return mode === 'wayland' && !!x11Display && monitors > 1 && !argv.some(arg => arg.startsWith('--ozone-platform'))
}

/**
 * Chromium chooses the mode before our code runs, so the program has to start again.
 * shortcut: goes away when Electron supports xdg-session-management (electron/electron#56078)
 * @returns {boolean} the caller has to exit
 */
export function restartOnX11() {
  if (process.platform !== 'linux' ||
    !needsX11(app.commandLine.getSwitchValue('ozone-platform'), process.argv, process.env.DISPLAY, countMonitors())) {
    return false
  }

  // Not `app.relaunch`: it does not work with an AppImage, and the system does not let a program
  // that it started ask for the password (NoNewPrivs), so the update of the deb would fail
  app.releaseSingleInstanceLock()
  cp.spawn(process.env.APPIMAGE ?? process.execPath, [...process.argv.slice(1), '--ozone-platform=x11'], { detached: true, stdio: 'ignore' }).unref()
  return true
}

/**
 * A maximized window can move to another monitor, but its normal place stays on the old one
 * @param {Electron.BrowserWindow} window
 * @param {Electron.Screen} screen
 */
export function getPlace(window, screen) {
  const place = window.getNormalBounds()
  const display = screen.getDisplayMatching(window.getBounds())
  if (screen.getDisplayMatching(place).id === display.id) { return place }

  const { x, y } = display.workArea
  return { ...place, x, y }
}
