import { spawn } from 'child_process'
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'fs'
import path from 'path'

/** The same as `desktopName` in package.json: the desktop finds the entry of a window by it */
const DESKTOP_NAME = 'desktube.desktop'

/**
 * The entry of the applications menu. The desktop takes the icon of the window from it.
 * @param {string} appImage
 * @param {string} icon
 */
export function desktopEntry(appImage, icon) {
  // Two levels: a quoted argument of Exec, inside a string value of the file
  const exec = appImage.replaceAll(/["`$\\]/g, '\\$&').replaceAll('%', '%%').replaceAll('\\', '\\\\')
  const text = (value) => value.replaceAll('\\', '\\\\')

  return `[Desktop Entry]
Type=Application
Name=DeskTube
Exec="${exec}" %U
TryExec=${text(appImage)}
Icon=${text(icon)}
StartupWMClass=${path.basename(DESKTOP_NAME, '.desktop')}
MimeType=x-scheme-handler/desktube;
Categories=AudioVideo;Video;Player;
Terminal=false
`
}

/** @returns {string | null} the path of the AppImage this app runs from */
export function runningAppImage() {
  const { APPIMAGE, APPDIR } = process.env

  // The variables may also come from another AppImage that started this app
  return APPIMAGE && APPDIR && process.execPath.startsWith(APPDIR + path.sep) ? realpathSync(APPIMAGE) : null
}

/**
 * GNOME keeps the name, icon and path of an entry it already shows until the next login.
 * It reads them again only when the entry leaves the menu, so the old one is hidden for a moment.
 * A separate process puts the new one in place, because the app may quit before that.
 * @param {string} file
 * @param {string} entry
 * @param {number} seconds GNOME looks for changes about every 5 seconds
 */
export function replaceEntry(file, entry, seconds = 7) {
  writeFileSync(`${file}.new`, entry)
  writeFileSync(file, `${entry}NoDisplay=true\n`)
  spawn('sh', ['-c', 'sleep "$1"; mv -f "$2" "$3"', 'sh', String(seconds), `${file}.new`, file], { detached: true, stdio: 'ignore' })
    .on('error', () => writeFileSync(file, entry))
    .unref()
}

/**
 * An AppImage is not installed, so without this its window has no icon and the applications menu does not list it.
 * @param {string} userData
 * @param {string | null} appImage
 */
export function registerAppImage(userData, appImage = runningAppImage()) {
  const { HOME, XDG_DATA_HOME } = process.env

  if (!appImage) { return }

  try {
    const folder = path.join(XDG_DATA_HOME || path.join(HOME, '.local/share'), 'applications')
    const file = path.join(folder, DESKTOP_NAME)

    // The deb brings its own entry, but an entry of the AppImage hides it and must stay current
    if (!existsSync(file) && existsSync(path.join('/usr/share/applications', DESKTOP_NAME))) { return }

    // The desktop keeps the picture of a known path, so a new icon needs a new name
    const icon = path.join(userData, 'desktube.png')
    if (!existsSync(icon)) { writeFileSync(icon, readFileSync(path.join(__dirname, '../_icons/iconColor.png'))) }

    // GNOME keeps the first path it saw until the next login, so the entry names a link that never moves
    const link = path.join(userData, 'DeskTube.AppImage')
    rmSync(link, { force: true })
    symlinkSync(appImage, link)

    const entry = desktopEntry(link, icon)
    if (!existsSync(file)) {
      mkdirSync(folder, { recursive: true })
      writeFileSync(file, entry)
    } else if (readFileSync(file, 'utf-8') !== entry) {
      replaceEntry(file, entry)
    }
  } catch (error) {
    console.error('The app could not be added to the applications menu', error)
  }
}
