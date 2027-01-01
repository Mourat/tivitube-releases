import assert from 'node:assert/strict'
import { test } from 'node:test'

import { changeLikeStatus, forgetLikeStatuses, getKnownLikeStatus, readLikeStatus } from '../src/renderer/helpers/api/like-status.js'

const saved = {}
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: key => saved[key] ?? null,
    setItem: (key, value) => { saved[key] = value },
    removeItem: key => { delete saved[key] }
  }
})

const send = async () => {}

test('a rating is known when the video is shown again', async () => {
  await changeLikeStatus('a', 'LIKE', send)
  assert.equal(getKnownLikeStatus('a'), 'LIKE')
  // After a reload
  assert.deepEqual(JSON.parse(saved.likeStatuses), [['a', 'LIKE']])
  forgetLikeStatuses()
  assert.equal(getKnownLikeStatus('a'), undefined)
})

test('a late answer does not take away a new like', async () => {
  let answer
  const reading = readLikeStatus('b', () => new Promise(resolve => { answer = resolve }))
  await changeLikeStatus('b', 'LIKE', send)
  answer('INDIFFERENT')
  assert.equal(await reading, 'LIKE')
})

test('a refused rating is taken back', async () => {
  const refuse = async () => { throw new Error('refused') }
  await assert.rejects(changeLikeStatus('c', 'LIKE', refuse))
  assert.equal(getKnownLikeStatus('c'), undefined)
  await changeLikeStatus('c', 'DISLIKE', send)
  await assert.rejects(changeLikeStatus('c', 'LIKE', refuse))
  assert.equal(getKnownLikeStatus('c'), 'DISLIKE')
})

test('an answer without a status is not kept', async () => {
  assert.equal(await readLikeStatus('d', async () => undefined), 'INDIFFERENT')
  assert.equal(getKnownLikeStatus('d'), undefined)
})
