import assert from 'node:assert/strict'
import test from 'node:test'

import { isAccountAllowed, loadWithAccount, notePieceRefused, unlockAddresses } from '../src/renderer/helpers/api/account-video.js'

const ask = async (answer) => {
  const requests = []
  globalThis.window = { ftElectron: { accountRequest: async (...request) => { requests.push(request); return answer() } } }
  return [await loadWithAccount('testvid0001', 20000), requests]
}

test('the files with an address are taken, with one request', async () => {
  const [answer, requests] = await ask(() => ({
    playabilityStatus: { status: 'OK' },
    streamingData: { serverAbrStreamingUrl: 'x', adaptiveFormats: [{ itag: 1, signatureCipher: 's=1' }, { itag: 2 }, { itag: 3, url: 'y' }] }
  }))
  assert.deepEqual(answer.streamingData, { adaptiveFormats: [{ itag: 1, signatureCipher: 's=1' }, { itag: 3, url: 'y' }] })
  assert.equal(requests.length, 1)
  assert.equal(requests[0][1].playbackContext.contentPlaybackContext.signatureTimestamp, 20000)
})

test('a refusal for the account too, no addresses or no sign-in leave the first answer', async () => {
  assert.equal((await ask(() => ({ playabilityStatus: { status: 'LOGIN_REQUIRED' } })))[0], null)
  assert.equal((await ask(() => ({ playabilityStatus: { status: 'OK' }, streamingData: { adaptiveFormats: [{ itag: 1 }] } })))[0], null)
  assert.equal((await ask(() => { throw new Error('Not signed in') }))[0], null)
})

test('each address is unlocked once', async () => {
  const format = { signature_cipher: 's', decipher: async () => 'open' }
  await unlockAddresses({ adaptive_formats: [format] }, {})
  assert.equal(format.url, 'open')
  assert.equal(format.signature_cipher, undefined)
})

test('refused pieces: a new session, then an hour without the account, and then no more', () => {
  assert.equal(notePieceRefused({ fromAccount: true, tried: 0 }, 0), true)
  assert.equal(isAccountAllowed(1), true)
  assert.equal(notePieceRefused({ fromAccount: false, tried: 1 }, 0), false)
  assert.equal(isAccountAllowed(1), true)
  assert.equal(notePieceRefused({ fromAccount: true, tried: 1 }, 0), true)
  assert.equal(isAccountAllowed(1), false)
  assert.equal(isAccountAllowed(3600_000), true)
  assert.equal(notePieceRefused({ fromAccount: false, tried: 2 }, 0), false)
})

test('a live stream needs its list', async () => {
  const live = (streamingData) => () => ({ playabilityStatus: { status: 'OK' }, videoDetails: { isLive: true }, streamingData })
  assert.equal((await ask(live({ adaptiveFormats: [{ url: 'x' }] })))[0], null)
  assert.ok((await ask(live({ hlsManifestUrl: 'x' })))[0])
})

test('when the account does not get a video without ads, it is asked for in the usual way from then on', async () => {
  const sent = []
  globalThis.window = { ftElectron: { accountRequest: async (_path, { params }) => {
    sent.push(params)
    return params ? { playabilityStatus: { status: 'UNPLAYABLE' } } : { playabilityStatus: { status: 'OK' }, streamingData: { adaptiveFormats: [{ url: 'x' }] } }
  } } }
  assert.ok(await loadWithAccount('testvid0001', 20000, 'no ads'))
  assert.ok(await loadWithAccount('testvid0002', 20000, 'no ads'))
  assert.deepEqual(sent, ['no ads', undefined, undefined])
})
