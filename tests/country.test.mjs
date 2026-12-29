import assert from 'node:assert/strict'
import { test } from 'node:test'

import { readCountry } from '../src/main/country.js'
import { answer } from './offline/answers.mjs'

test('reads the country from an answer of YouTube', () => {
  const { responseContext } = JSON.parse(answer(new URL('https://www.youtube.com/youtubei/v1/browse'), '{}').body)
  assert.equal(readCountry(responseContext.visitorData), 'FR')
})

test('no country in the visitor data', () => {
  assert.equal(readCountry(undefined), '')
  assert.equal(readCountry(Buffer.from('\n\x0babcdefghijk(\x01').toString('base64')), '')
})
