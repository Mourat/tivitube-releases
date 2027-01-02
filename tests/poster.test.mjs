import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const code = readFileSync(new URL('../src/renderer/helpers/player/poster.js', import.meta.url), 'utf8')
  .replace(/^import .*$/m, 'const getShortPicture = id => `upright/${id}`')
const { choosePoster } = await import(`data:text/javascript,${encodeURIComponent(code)}`)

/** What the player shows, one after another, when the large picture has this width */
function shown(named, isShort, width) {
  globalThis.Image = class { naturalWidth = width; set src(_) { this.onload() } }
  const urls = []
  choosePoster('abc', named, isShort, url => urls.push(url))
  return urls
}

const small = { url: 'small', width: 480 }
const large = 'https://i.ytimg.com/vi/abc/hq720.jpg'

test('the player shows a sharp picture although YouTube names a small one', () => {
  assert.deepEqual(shown(small, false, 1280), [large])
  assert.deepEqual(shown({ url: 'max', width: 1920 }, false, 1280), ['max'])
  assert.deepEqual(shown(undefined, false, 1280), [large])
  assert.deepEqual(shown(small, true, 405), ['upright/abc'])
})

test('the small one comes back when YouTube has no large one', () => {
  assert.deepEqual(shown(small, false, 120), [large, 'small'])
})
