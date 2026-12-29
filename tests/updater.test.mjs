import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { download, findUpdate, installDeb, pathAfterUpdate, replaceApp } from '../src/main/updater.js'

const sha256 = createHash('sha256').update('new').digest('hex')
const release = tag => ({
  tag_name: tag,
  assets: [
    { name: 'DeskTube-0.1.10-mac-intel.dmg', digest: 'sha256:0', browser_download_url: 'wrong' },
    { name: 'DeskTube-0.1.10-linux.AppImage', digest: `sha256:${sha256}`, browser_download_url: 'right' }
  ]
})

function folder(t) {
  const path = mkdtempSync(join(tmpdir(), 'desktube-updater-'))
  t.after(() => rmSync(path, { recursive: true }))
  return path
}

test('finds only a newer release and the file for this system', () => {
  const find = (tag, version) => findUpdate(release(tag), version, '-linux.AppImage')

  assert.deepEqual(find('v0.1.10', '0.1.9'), { version: '0.1.10', url: 'right', sha256 })
  assert.equal(find('v0.1.10', '0.1.10'), null)
  assert.equal(find('v0.1.9', '0.1.10'), null)
  assert.equal(find('v../../1.2.3', '0.1.9'), null)
  assert.equal(findUpdate(release('v0.1.10'), '0.1.9', '.exe').sha256, undefined)
})

test('keeps a download only with the right checksum', async t => {
  const file = join(folder(t), 'update', '0.1.10.AppImage')

  await assert.rejects(download({ url: '', sha256 }, file, async () => new Response('damaged')), /damaged/)
  assert.equal(existsSync(file), false)

  await download({ url: '', sha256 }, file, async () => new Response('new'))
  assert.equal(readFileSync(file, 'utf-8'), 'new')
})

test('replaces the app, or leaves the old one in its place', t => {
  const path = folder(t)
  const [old, fresh, renamed] = ['App-0.1.9.AppImage', '.fresh.AppImage', 'App.AppImage'].map(name => join(path, name))
  writeFileSync(old, 'old')

  assert.throws(() => replaceApp(fresh, old, renamed))
  assert.equal(readFileSync(old, 'utf-8'), 'old')

  writeFileSync(fresh, 'new')
  replaceApp(fresh, old, renamed)
  assert.deepEqual(readdirSync(path), ['App.AppImage'])
  assert.equal(readFileSync(renamed, 'utf-8'), 'new')
})

test('takes the version and the earlier name out of the file name, unless that place is taken', () => {
  assert.equal(pathAfterUpdate('/a/DeskTube-0.1.43-linux.AppImage', '0.1.43'), '/a/DeskTube-linux.AppImage')
  assert.equal(pathAfterUpdate('/a/YouDesk.app', '0.1.43'), '/a/DeskTube.app')
  assert.equal(pathAfterUpdate('/a/My tube.AppImage', '0.1.43'), '/a/My tube.AppImage')

  const path = mkdtempSync(join(tmpdir(), 'desktube-updater-'))
  writeFileSync(join(path, 'DeskTube.app'), '')
  assert.equal(pathAfterUpdate(join(path, 'YouDesk.app'), '0.1.43'), join(path, 'YouDesk.app'))
  rmSync(path, { recursive: true })
})

test('installs the deb, and a closed password question is not an error', async () => {
  const exit = code => async () => { throw Object.assign(new Error('exit'), { code }) }

  assert.equal(await installDeb('/a.deb', async () => {}), true)
  assert.equal(await installDeb('/a.deb', exit(126)), false)
  await assert.rejects(installDeb('/a.deb', exit(100)))
})
