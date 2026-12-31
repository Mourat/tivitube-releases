import assert from 'node:assert/strict'
import test from 'node:test'

import { decodeTranslation, encodeAudio, encodeRequest, parseToken, sign, translate } from '../src/main/voice-over-api.js'
import { createOrders } from '../src/main/voice-over-orders.js'
import { getLanguageName, getOtherVoice, getVoiceLanguage } from '../src/renderer/helpers/player/voice-languages.js'

// The bytes come from a script that the live service answered on 2026-12-24
const REQUEST = '1a1c68747470733a2f2f796f7574752e62652f61697263417275766e4b6b28013100000000008091403801720272757801800102'

test('encodes and signs a request', async () => {
  const body = encodeRequest({ videoId: 'aircAruvnKk', duration: 1120, to: 'ru' }, false)

  assert.equal(body.toString('hex'), REQUEST)
  assert.equal(await sign(body), 'c310fac29ae2a0dba4fda651a676c32d3010d2bf793de536d3b71173db6ac3d9')
  assert.equal(encodeRequest({ videoId: 'aircAruvnKk', duration: 1120, to: 'ru' }, true).toString('hex'), REQUEST + '900101')
})

test('decodes a translation', () => {
  const answer = Buffer.from('0a1968747470733a2f2f6578616d706c652e636f6d2f612e6d703311d34d6210d87f91402005282c30003a093531323034383530324202656e', 'hex')

  assert.deepEqual(decodeTranslation(answer), {
    status: 5, url: 'https://example.com/a.mp3', remaining: 44, id: '512048502', language: 'en', isLive: false
  })
})

test('drops a link without https and rejects a cut message', () => {
  assert.equal(decodeTranslation(Buffer.from('0a08687474703a2f2f61', 'hex')).url, null)
  assert.throws(() => decodeTranslation(Buffer.from('0a1968747470', 'hex')))
})

test('takes the ordinary voice when the live ones need an account', async () => {
  const session = Buffer.from('0a036b657910e807', 'hex') // key, 1000 seconds
  const needsAccount = Buffer.from('2007', 'hex')
  const ordinary = Buffer.from('0a0b68747470733a2f2f612f622001', 'hex') // https://a/b, finished
  const answers = [session, needsAccount, ordinary]

  const result = await translate(async () => new Response(answers.shift()), { videoId: 'aircAruvnKk', duration: 1120, to: 'ru', isLive: true })

  assert.equal(result.url, 'https://a/b')
  assert.equal(result.needsAccount, true)
  assert.equal(result.isLater, false)
})

test('asks without the account when Yandex forbids it', async () => {
  const live = Buffer.from('0a0b68747470733a2f2f612f6220015001', 'hex') // https://a/b, finished, live
  const accounts = []
  const fetch = async (url, { headers }) => {
    if (url.endsWith('/session/create')) { return new Response(Buffer.from('0a036b657910e807', 'hex')) }
    accounts.push(headers.Authorization)
    return headers.Authorization ? new Response('', { status: 403 }) : new Response(live)
  }

  const result = await translate(fetch, { videoId: 'aircAruvnKk', duration: 1120, to: 'ru', isLive: true, token: 'secret' })

  assert.deepEqual(accounts, ['OAuth secret', undefined])
  assert.equal(result.isLive, true)
  assert.equal(result.isAccountRefused, true)
})

test('tells a token from a code', () => {
  const token = 'y0_AgAAAAA-example_token-0123456789abcdef'

  assert.equal(parseToken('1234567'), null)
  assert.equal(parseToken('abcdefgh12345678'), null)
  assert.deepEqual(parseToken(token), { token, expiresIn: 365 * 24 * 3600 })
  assert.deepEqual(
    parseToken(`https://oauth.yandex.ru/verification_code#access_token=${token}&token_type=bearer&expires_in=100`),
    { token, expiresIn: 100 }
  )
})

test('sends the sound in pieces, once, when Yandex has no translation', async () => {
  const session = Buffer.from('0a036b657910e807', 'hex')
  const wantsAudio = Buffer.from('200628243a026964', 'hex') // 36 seconds, id
  const waiting = Buffer.from('200228243a026964', 'hex')
  const video = { videoId: 'aircAruvnKk', duration: 1120, to: 'ru', isLive: false }
  const sent = []
  const answers = [session, wantsAudio, wantsAudio, Buffer.from('0801', 'hex'), Buffer.from('0802', 'hex'), waiting, wantsAudio]
  const fetch = async (url, { method }) => {
    sent.push(`${method} ${url.split('/').at(-1)}`)
    return new Response(answers.shift())
  }
  // The session of the test before this one is still good
  answers.shift()

  assert.equal((await translate(fetch, video)).canOrder, true)

  const ordered = await translate(fetch, { ...video, audio: new Uint8Array(6000000) })
  assert.equal(ordered.isLater, true)
  assert.equal(ordered.canOrder, false)
  assert.deepEqual(sent.splice(0), ['POST translate', 'POST translate', 'PUT audio', 'PUT audio', 'POST translate'])

  const later = await translate(fetch, { ...video, audio: new Uint8Array(1) })
  assert.equal(later.isLater, true)
  assert.deepEqual(sent, ['POST translate'])
})

test('live voices can be ordered while the ordinary one is ready', async () => {
  const wantsAudio = Buffer.from('200628243a016c', 'hex')
  const ordinary = Buffer.from('0a0b68747470733a2f2f612f622001', 'hex')
  const answers = [wantsAudio, ordinary]

  const result = await translate(async () => new Response(answers.shift()), { videoId: 'aircAruvnKk', duration: 1120, to: 'ru', isLive: true })

  assert.equal(result.url, 'https://a/b')
  assert.equal(result.canOrder, true)
})

test('an order of live voices does not end with the ordinary one', async () => {
  const answers = [{ url: 'https://a/b', isLive: false, isLater: true }, { url: 'https://a/live', isLive: true, isLater: false }]
  let questions = 0
  const orders = createOrders(async () => { questions++; return answers.shift() }, { onWait: () => {}, onEnd: () => {} }, async () => {})

  assert.equal(await orders.add({ videoId: 'a', duration: 10, to: 'ru', isLive: true, texts: {} }), true)
  assert.equal(questions, 2)
})

test('asks for other languages', () => {
  const body = encodeRequest({ videoId: 'aircAruvnKk', duration: 1120, from: 'en', to: 'kk' }, false).toString('hex')
  assert.ok(body.includes('38014202656e4801' + '72026b6b'))
})

test('the voice speaks the language of the app when Yandex can', () => {
  assert.equal(getVoiceLanguage('', 'kk'), 'kk')
  assert.equal(getVoiceLanguage('', 'en-GB'), 'en')
  assert.equal(getVoiceLanguage('', 'fr-FR'), 'en')
  assert.equal(getVoiceLanguage('ru', 'fr-FR'), 'ru')
  // A video in the language of the voice is translated into another one
  assert.equal(getOtherVoice('ru'), 'en')
  assert.equal(getOtherVoice('en'), 'ru')
  assert.equal(getLanguageName('kk', 'ru'), 'Казахский')
})

test('another language is another order', async () => {
  let questions = 0
  const orders = createOrders(async () => { questions++; return { url: 'https://a/b' } }, { onWait: () => {}, onEnd: () => {} })
  const order = { videoId: 'a', duration: 10, to: 'ru', isLive: false, texts: {} }
  await Promise.all([orders.add(order), orders.add({ ...order, to: 'kk' })])
  assert.equal(questions, 2)
  assert.equal(orders.getChoice('a').to, 'kk')
})

test('only the last piece of the sound has the number of pieces', () => {
  // VideoTranslationAudioRequest in yandex.proto of vot.js
  assert.equal(encodeAudio('v', 'id', 'f', Buffer.from('ab'), 0, 2).toString('hex'), '0a0269641212' + Buffer.from('https://youtu.be/v').toString('hex') + '220b0a0412026162' + '1a0166' + '2001')
  assert.equal(encodeAudio('v', 'id', 'f', Buffer.from('ab'), 1, 2).toString('hex'), '0a0269641212' + Buffer.from('https://youtu.be/v').toString('hex') + '220f0a06080112026162' + '1002' + '1a0166' + '2001')
})

test('waits for an ordered translation and tells about it once', async () => {
  const later = { url: null, isLater: true, remaining: 1 }
  const answers = [later, new Error('No network'), later, { url: 'https://a/b' }]
  const waiting = []
  const ended = []
  const pauses = []
  const orders = createOrders(async () => {
    const answer = answers.shift()
    if (answer instanceof Error) { throw answer }
    return answer
  }, {
    onWait: list => waiting.push(list.length),
    onEnd: (order, isReady) => ended.push([order.videoId, isReady])
  }, async (time) => { pauses.push(time) })

  const order = { videoId: 'a', duration: 10, to: 'ru', isLive: true, texts: {} }
  const [first, second] = await Promise.all([orders.add(order), orders.add(order)])

  assert.deepEqual([first, second], [true, true])
  assert.deepEqual(waiting, [1, 0])
  assert.deepEqual(ended, [['a', true]])
  assert.deepEqual(pauses, [15000, 15000, 15000])
  assert.deepEqual(orders.getChoice('a'), { mode: 'live', from: undefined, to: 'ru' })
  orders.remove('a')
  assert.equal(orders.getChoice('a'), null)
})

test('an order ends when Yandex cannot translate or did not get the sound', async () => {
  const events = { onWait: () => {}, onEnd: () => {} }
  const order = { videoId: 'a', duration: 10, to: 'ru', isLive: false, texts: {} }

  const refused = createOrders(async () => ({ url: null, isLater: false }), events)
  assert.equal(await refused.add(order), false)
  assert.equal(refused.getChoice('a'), null)

  assert.equal(await createOrders(async () => { throw new Error('No network') }, events).add(order), false)
})

// The last one: a refusal ends the session that the tests above share
test('tells what Yandex answered when it forbids both', async () => {
  const fetch = async (url) => url.endsWith('/session/create')
    ? new Response(Buffer.from('0a036b657910e807', 'hex'))
    : new Response('<b>Not here</b>', { status: 403 })

  await assert.rejects(
    translate(fetch, { videoId: 'aircAruvnKk', duration: 1120, to: 'ru', isLive: true, token: 'secret' }),
    { status: 403, message: '/video-translation/translate answered 403 Not here, with the account 403' }
  )
})
