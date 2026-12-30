import assert from 'node:assert/strict'
import test from 'node:test'

import { isOffered, newerRelease } from '../src/android/update.js'

const release = (tag, name = 'TiviTube.apk') => ({ tag_name: tag, assets: [{ name, browser_download_url: 'https://github.com/file' }] })

test('only a newer version with a file for Android is offered', () => {
  assert.deepEqual(newerRelease(release('v0.10.0'), '0.9.9'), { version: '0.10.0', url: 'https://github.com/file' })
  assert.equal(newerRelease(release('v0.9.9'), '0.9.9'), null)
  assert.equal(newerRelease(release('v0.9.8'), '0.9.9'), null)
  assert.equal(newerRelease(release('test'), '0.0.1'), null)
  assert.equal(newerRelease(release('v1.0.0', 'source.zip'), '0.9.9'), null)
})

test('a version that was put off is offered again after a day, a newer one at once', () => {
  const putOff = { version: '0.2.0', at: 1000 }
  assert.equal(isOffered(null, null, 0), false)
  assert.equal(isOffered('0.2.0', null, 0), true)
  assert.equal(isOffered('0.2.0', putOff, 1000 + 3_600_000), false)
  assert.equal(isOffered('0.2.0', putOff, 1000 + 86_400_000), true)
  assert.equal(isOffered('0.3.0', putOff, 2000), true)
})
