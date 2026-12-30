import assert from 'node:assert/strict'
import test from 'node:test'

import { isConnectionLost, secondsToRetry } from '../src/renderer/helpers/player/connection-loss.js'

const error = (code, reason, category = 1) => ({ category, code, data: ['uri', reason] })

test('a lost connection is waited for up to a minute', () => {
  const lost = error(1002, new TypeError('Failed to fetch'))
  assert.deepEqual([0, 1, 2, 3, 9].map(tries => secondsToRetry(lost, tries, 0)), [1, 2, 4, 8, 8])
  assert.equal(secondsToRetry(lost, 9, 61000), null)
})

test('only no answer at all is a lost connection', () => {
  assert.equal(isConnectionLost(error(1002, new TypeError('Failed to fetch'))), true)
  assert.equal(isConnectionLost(error(1002, new Error('SABR Error: type: x, code: 1'))), false)
  assert.equal(isConnectionLost(error(1001, 503)), false)
})

test('a fault of the server or a piece that comes too slowly is tried three times', () => {
  assert.equal(secondsToRetry(error(1003, undefined), 0, 0), 1)
  assert.equal(secondsToRetry(error(1003, undefined), 3, 0), null)
  assert.equal(secondsToRetry(error(1001, 503), 0, 0), 1)
  assert.equal(secondsToRetry(error(1001, 503), 3, 0), null)
  assert.equal(secondsToRetry(error(1002, new Error('Empty response, this should not happen')), 3, 0), null)
})

test('a refused session and other errors go on to the page at once', () => {
  assert.equal(secondsToRetry(error(1001, 403), 0, 0), null)
  assert.equal(secondsToRetry(error(1002, new Error('Invalid PO token')), 0, 0), null)
  assert.equal(secondsToRetry(error(1002, new Error('SABR Error: type: x, code: 1')), 0, 0), null)
  assert.equal(secondsToRetry(error(1004, undefined), 0, 0), null)
  assert.equal(secondsToRetry(error(1002, new TypeError('Failed to fetch'), 3), 0, 0), null)
})
