import { execFile, spawn } from 'child_process'
import { createHash } from 'crypto'
import { accessSync, constants, createWriteStream, existsSync, renameSync, rmSync } from 'fs'
import { chmod, copyFile, mkdir, mkdtemp, rename, rm } from 'fs/promises'
import { tmpdir } from 'os'
import path from 'path'
import { pipeline } from 'stream/promises'
import { promisify } from 'util'

import { registerAppImage, runningAppImage } from './appimage.js'

const run = promisify(execFile)

const LATEST_RELEASE = 'https://api.github.com/repos/Mourat/desktube-releases/releases/latest'
const DOWNLOAD_PAGE = 'https://github.com/Mourat/desktube-releases/releases/latest'
const FIRST_CHECK = 5_000
const NEXT_CHECK = 6 * 60 * 60 * 1000

/** The ends of the file names on the download page */
const PACKAGES = {
  linux: '-linux.AppImage',
  win32: '-windows-setup.exe',
  darwin: process.arch === 'arm64' ? '-mac-apple-silicon.dmg' : '-mac-intel.dmg'
}

const DEB = '_amd64.deb'

/**
 * @typedef {object} Update
 * @property {string} version
 * @property {((restart: boolean) => void) | null} install null: this copy of the app cannot be replaced, only the download page helps
 * @property {string} [deb] the package, installed only by the button, because the system asks for a password
 * @property {boolean} [installing]
 */

/** @type {Update | null} */
let update = null
let app
let listener = () => {}

/** The update that waits for a restart */
export const getUpdate = () => update

/** @param {() => void} callback */
export function onUpdate(callback) { listener = callback }

/**
 * Looks for a newer release, downloads it, and installs it when the app quits.
 * Not electron-updater: on macOS that one needs an app with a paid signature.
 * @param {object} options
 * @param {string} options.version
 * @param {string} options.userData
 * @param {typeof fetch} options.fetch
 * @param {() => void} options.quit
 * @param {(url: string) => void} options.openExternal
 */
export function startUpdates(options) {
  app = options
  const check = () => checkForUpdate().catch(error => console.error('The app could not be updated', error))
  setTimeout(check, FIRST_CHECK)
  setInterval(check, NEXT_CHECK)
}

/**
 * @param {{tag_name: string, assets: {name: string, digest: string, browser_download_url: string}[]}} release as the API of GitHub gives it
 * @param {string} version of this app
 * @param {string} ending of the file for this system
 */
export function findUpdate(release, version, ending) {
  const latest = /^v(\d+\.\d+\.\d+)$/.exec(release.tag_name)?.[1]
  if (!latest || latest.localeCompare(version, 'en', { numeric: true }) <= 0) { return null }

  const asset = release.assets.find(({ name }) => name.endsWith(ending))
  const sha256 = /^sha256:([\da-f]{64})$/.exec(asset?.digest)?.[1]
  return { version: latest, url: asset?.browser_download_url, sha256 }
}

/** @type {Promise<string | null> | null} */
let running = null

/**
 * Also downloads what it finds. A second call waits for the first one
 * @returns {Promise<string | null>} the newer version
 */
export function checkForUpdate() {
  running ??= lookForUpdate().finally(() => { running = null })
  return running
}

async function lookForUpdate() {
  if (!update) {
    const response = await app.fetch(LATEST_RELEASE)
    if (!response.ok) { throw new Error(`GitHub answered ${response.status}`) }

    const folder = path.join(app.userData, 'update')
    const deb = isDeb()
    const ending = deb ? DEB : PACKAGES[process.platform]
    const found = findUpdate(await response.json(), app.version, ending)
    if (!found) {
      await rm(folder, { recursive: true, force: true })
      return null
    }

    const target = deb || replaceableApp()
    // Without the checksum the release is not one of ours, or a file is missing
    if (target && found.sha256) {
      const file = path.join(folder, found.version + ending)
      if (!existsSync(file)) { await download(found, file) }
      update = deb
        ? { version: found.version, install: null, deb: file }
        : { version: found.version, install: await prepare(file, target) }
    } else {
      update = { version: found.version, install: null }
    }
    listener()
  }
  return update.version
}

/** Whether this copy came from the deb. It also needs a way to ask for the password */
function isDeb() {
  return process.platform === 'linux' && process.execPath === '/opt/DeskTube/desktube' &&
    existsSync('/var/lib/dpkg/info/desktube.list') && existsSync('/usr/bin/pkexec')
}

/** @returns {string | null} what the update replaces, null when it cannot (a portable exe, an app that runs from its dmg) */
function replaceableApp() {
  if (process.platform === 'win32') {
    // Only the installer brings an uninstaller
    const uninstaller = path.join(path.dirname(process.execPath), `Uninstall ${path.basename(process.execPath)}`)
    return existsSync(uninstaller) ? process.execPath : null
  }

  const target = process.platform === 'darwin' ? path.resolve(process.execPath, '../../..') : runningAppImage()
  if (!target) { return null }

  try {
    accessSync(path.dirname(target), constants.W_OK)
    return target
  } catch {
    return null
  }
}

/** The file gets its name only when it is complete and has the right checksum */
export async function download({ url, sha256 }, file, fetch = app.fetch) {
  await rm(path.dirname(file), { recursive: true, force: true })
  await mkdir(path.dirname(file), { recursive: true })

  const response = await fetch(url)
  if (!response.ok) { throw new Error(`The download answered ${response.status}`) }

  const hash = createHash('sha256')
  await pipeline(response.body, async function * (chunks) {
    for await (const chunk of chunks) {
      hash.update(chunk)
      yield chunk
    }
  }, createWriteStream(`${file}.part`))

  if (hash.digest('hex') !== sha256) { throw new Error('The downloaded update is damaged') }
  await rename(`${file}.part`, file)
}

/**
 * Does everything that takes time, so that the installation is only a change of names.
 * @param {string} file
 * @param {string} target
 */
async function prepare(file, target) {
  if (process.platform === 'win32') {
    return (restart) => {
      const installer = spawn(file, ['--updated', '/S', ...restart ? ['--force-run'] : []], { detached: true, stdio: 'ignore' })
      installer.on('error', error => console.error('The installer did not start', error))
      installer.unref()
    }
  }

  // In the same folder, because a file cannot be moved to another disk in one step
  const extension = path.extname(target)
  const fresh = path.join(path.dirname(target), `.desktube-update${extension}`)
  await rm(fresh, { recursive: true, force: true })

  if (process.platform === 'darwin') {
    const disk = await mkdtemp(path.join(tmpdir(), 'desktube-update-'))
    await run('hdiutil', ['attach', file, '-nobrowse', '-readonly', '-mountpoint', disk])
    try {
      await run('ditto', [path.join(disk, 'DeskTube.app'), fresh])
    } finally {
      await run('hdiutil', ['detach', disk, '-force'])
      await rm(disk, { recursive: true, force: true })
    }

    return (restart) => {
      const newPath = pathAfterUpdate(target, app.version)
      replaceApp(fresh, target, newPath)
      if (restart) { startAfterQuit('open', newPath, '--args') }
    }
  }

  await copyFile(file, fresh)
  await chmod(fresh, 0o755)

  return (restart) => {
    const newPath = pathAfterUpdate(target, app.version)
    replaceApp(fresh, target, newPath)
    registerAppImage(app.userData, newPath)
    if (restart) { startAfterQuit(newPath) }
  }
}

/**
 * A number in the name would be wrong after the update. A copy that came here by itself from 0.1.41 still has the name of that time.
 * @param {string} file
 * @param {string} version
 */
export function pathAfterUpdate(file, version) {
  const renamed = path.join(path.dirname(file), path.basename(file).replace(`-${version}`, '').replace(/^YouDesk\b/, 'DeskTube'))
  return existsSync(renamed) ? file : renamed
}

/**
 * The running app keeps its open files, so this is safe before it ends.
 * @param {string} fresh
 * @param {string} old
 * @param {string} newPath
 */
export function replaceApp(fresh, old, newPath) {
  const aside = path.join(path.dirname(old), `.desktube-old${path.extname(old)}`)
  rmSync(aside, { recursive: true, force: true })
  renameSync(old, aside)
  try {
    renameSync(fresh, newPath)
  } catch (error) {
    renameSync(aside, old)
    throw error
  }
  rmSync(aside, { recursive: true, force: true })
}

/** Only one copy of the app can run, so the new one has to wait for the end of this one */
export function startAfterQuit(...command) {
  const options = process.argv.slice(1).filter(argument => argument.startsWith('--'))
  spawn('/bin/sh', [
    '-c', 'while kill -0 "$0" 2>/dev/null; do sleep 0.1; done; exec "$@"', String(process.pid), ...command, ...options
  ], { detached: true, stdio: 'ignore' }).unref()
}

/**
 * @param {string} file
 * @returns {Promise<boolean>} false: the user closed the question for the password
 */
export async function installDeb(file, execute = run) {
  try {
    // apt-get and not dpkg, because a new version may need more packages
    await execute('/usr/bin/pkexec', ['/usr/bin/apt-get', 'install', '-y', '-o', 'DPkg::Lock::Timeout=60', file])
    return true
  } catch (error) {
    if (error.code === 126) { return false }
    throw error
  }
}

let restart = false

function install() {
  const { install: installNow } = update
  update.install = null
  installNow(restart)
}

export function installOnQuit() {
  if (!update?.install) { return }

  try {
    install()
  } catch (error) {
    console.error('The update could not be installed', error)
  }
}

/** The button in the strip of tabs */
export async function restartToUpdate() {
  if (update?.installing) { return }

  if (update?.deb) {
    update.installing = true
    listener()
    try {
      // The app stays open until the package is there, so nothing is lost without the password
      if (await installDeb(update.deb)) {
        startAfterQuit(process.execPath)
        app.quit()
      }
      return
    } catch (error) {
      console.error('The package could not be installed', error)
    } finally {
      update.installing = false
      listener()
    }
  }

  if (update?.install) {
    restart = true
    try {
      // The Windows installer closes a running app by force after a second, so there it starts when this one has ended
      if (process.platform !== 'win32') { install() }
      app.quit()
      return
    } catch (error) {
      console.error('The update could not be installed', error)
    }
  }
  app.openExternal(DOWNLOAD_PAGE)
}
