import { app, shell } from 'electron'
import asyncFs from 'fs/promises'
import path from 'path'

/**
 * @typedef {{ file: import('fs/promises').FileHandle, part: string, target: string }} Download
 * @type {Map<string, Download>} the files being written, by page and number
 */
const downloads = new Map()

/** @type {Map<string, string>} finished files, to show them in their folder */
const finished = new Map()

let lastId = 0

/** @param {string} filePath */
async function exists(filePath) {
  return await asyncFs.access(filePath).then(() => true, () => false)
}

/**
 * Opens a new file in the downloads folder. It has the ending ".part" until it is complete.
 * @param {import('electron').WebContents} page
 * @param {string} name
 */
export async function startDownload(page, name) {
  if (typeof name !== 'string' || name !== path.basename(name) || !/^[^.].*\.(?:mp4|m4a)$/.test(name)) {
    throw new Error('Invalid file name')
  }

  const folder = app.getPath('downloads')
  const { name: title, ext } = path.parse(name)

  let target = path.join(folder, name)
  for (let i = 1; await exists(target) || await exists(`${target}.part`); i++) {
    target = path.join(folder, `${title} (${i})${ext}`)
  }

  await asyncFs.mkdir(folder, { recursive: true })

  const id = `${page.id}-${++lastId}`
  const part = `${target}.part`
  downloads.set(id, { file: await asyncFs.open(part, 'wx'), part, target })

  // Nobody can finish the file once its tab is closed
  page.once('destroyed', () => finishDownload(page, id, false))

  return id
}

/**
 * @param {import('electron').WebContents} _page
 * @param {string} id
 * @param {Uint8Array} data
 */
export async function writeDownload(_page, id, data) {
  const download = downloads.get(id)
  if (!download || !(data instanceof Uint8Array)) { throw new Error('Unknown download') }

  // Unlike write(), it does not stop halfway
  await download.file.appendFile(data)
}

/**
 * @param {import('electron').WebContents} _page
 * @param {string} id
 * @param {boolean} complete false deletes the file
 */
export async function finishDownload(_page, id, complete) {
  const download = downloads.get(id)
  if (!download) { return }

  downloads.delete(id)
  await download.file.close()

  if (complete) {
    await asyncFs.rename(download.part, download.target)
    finished.set(id, download.target)
  } else {
    await asyncFs.rm(download.part, { force: true })
  }
}

/**
 * @param {import('electron').WebContents} _page
 * @param {string} id
 */
export function showDownload(_page, id) {
  if (finished.has(id)) { shell.showItemInFolder(finished.get(id)) }
}
