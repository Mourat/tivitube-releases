import assert from 'node:assert/strict'
import test from 'node:test'

import { getKnownVideo, rememberVideo } from '../src/renderer/helpers/known-videos.js'

test('the page of a video gets what the list has shown', () => {
  const video = { title: 'Title', views: '5 views', picture: 'picture' }
  rememberVideo('a', video)
  assert.deepEqual(getKnownVideo('a'), video)
  assert.equal(getKnownVideo('unknown').title, '')
  assert.match(getKnownVideo('unknown').picture, /unknown/)
})

test('only the last videos are kept, and one that is shown again counts as new', () => {
  const video = (title) => ({ title, views: '', picture: '' })
  rememberVideo('kept', video('kept'))
  rememberVideo('gone', video('gone'))
  for (let i = 0; i < 498; i++) { rememberVideo(`other ${i}`, video('other')) }
  rememberVideo('kept', video('kept'))
  rememberVideo('one more', video('one more'))
  assert.equal(getKnownVideo('kept').title, 'kept')
  assert.equal(getKnownVideo('gone').title, '')
})
