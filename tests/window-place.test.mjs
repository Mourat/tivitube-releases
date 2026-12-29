import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const source = readFileSync(new URL('../src/main/windowPlace.js', import.meta.url), 'utf8').replace(/^import .* from 'electron'$/m, '')
const { getPlace, needsX11 } = await import(`data:text/javascript,${encodeURIComponent(source)}`)

test('only a computer with several monitors and an X server leaves Wayland', () => {
  assert.equal(needsX11('wayland', ['app'], ':0', 2), true)
  assert.equal(needsX11('wayland', ['app'], ':0', 1), false)
  assert.equal(needsX11('wayland', ['app'], undefined, 2), false)
  assert.equal(needsX11('x11', ['app'], ':0', 2), false)
  assert.equal(needsX11('wayland', ['app', '--ozone-platform=x11'], ':0', 2), false, 'no endless restarts')
})

test('a maximized window is saved on the monitor where it is', () => {
  const displays = [{ id: 1, workArea: { x: 0, y: 30 } }, { id: 2, workArea: { x: 1536, y: 30 } }]
  const screen = { getDisplayMatching: ({ x }) => displays[x < 1536 ? 0 : 1] }
  const window = (normal, now) => ({ getNormalBounds: () => ({ x: normal, y: 90, width: 900, height: 600 }), getBounds: () => ({ x: now }) })

  assert.deepEqual(getPlace(window(100, 100), screen), { x: 100, y: 90, width: 900, height: 600 })
  assert.deepEqual(getPlace(window(100, 1536), screen), { x: 1536, y: 30, width: 900, height: 600 })
})
