import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { setTimeout } from 'node:timers/promises'

import { desktopEntry, registerAppImage, replaceEntry } from '../src/main/appimage.js'

test('quotes the path of the AppImage for the applications menu', () => {
  const lines = desktopEntry('/home/a b/100% $x.AppImage', '/home/a b/icon.png').split('\n')

  assert.ok(lines.includes('Exec="/home/a b/100%% \\\\$x.AppImage" %U'))
  assert.ok(lines.includes('TryExec=/home/a b/100% $x.AppImage'))
  assert.ok(lines.includes('Icon=/home/a b/icon.png'))
  assert.ok(lines.includes('StartupWMClass=desktube'))
})

test('keeps the path in the menu when the AppImage gets another name', { skip: existsSync('/usr/share/applications/desktube.desktop') }, () => {
  const folder = mkdtempSync(join(tmpdir(), 'desktube-test-'))
  const { XDG_DATA_HOME } = process.env
  process.env.XDG_DATA_HOME = folder
  try {
    writeFileSync(join(folder, 'desktube.png'), '')
    const entries = ['/a/App-1.AppImage', '/a/App.AppImage'].map(appImage => {
      registerAppImage(folder, appImage)
      assert.equal(readlinkSync(join(folder, 'DeskTube.AppImage')), appImage)
      return readFileSync(join(folder, 'applications', readdirSync(join(folder, 'applications'))[0]), 'utf-8')
    })
    assert.equal(entries[0], entries[1])
  } finally {
    if (XDG_DATA_HOME === undefined) { delete process.env.XDG_DATA_HOME } else { process.env.XDG_DATA_HOME = XDG_DATA_HOME }
    rmSync(folder, { recursive: true })
  }
})

test('hides a changed entry for a moment, so that the desktop reads it again', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'desktube test-'))
  const file = join(folder, 'app.desktop')
  try {
    writeFileSync(file, 'old\n')
    replaceEntry(file, 'new\n', 0.3)
    assert.equal(readFileSync(file, 'utf-8'), 'new\nNoDisplay=true\n')
    for (let i = 0; i < 50 && existsSync(`${file}.new`); i++) { await setTimeout(100) }
    assert.equal(readFileSync(file, 'utf-8'), 'new\n')
    assert.deepEqual(readdirSync(folder), ['app.desktop'])
  } finally {
    rmSync(folder, { recursive: true })
  }
})
