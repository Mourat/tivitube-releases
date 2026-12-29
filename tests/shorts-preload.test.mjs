import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const source = readFileSync(new URL('../src/renderer/helpers/api/shorts.js', import.meta.url), 'utf8')
const { getPreloadedShort, preloadShort, takePreloadedShort } = await import(`data:text/javascript,${encodeURIComponent(source)}`)

test('the next short is asked for once and used once', async () => {
  let requests = 0
  const load = async (id) => { requests++; return { id } }

  preloadShort('a', load)
  preloadShort('a', load)
  assert.equal(takePreloadedShort('b'), undefined)
  assert.deepEqual(await takePreloadedShort('a'), { id: 'a' })
  assert.equal(takePreloadedShort('a'), undefined)
  assert.equal(requests, 1)
})

test('a failed or an old answer is asked for again', async (t) => {
  preloadShort('a', () => Promise.reject(new Error('no network')))
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(takePreloadedShort('a'), undefined)

  t.mock.timers.enable({ apis: ['Date'] })
  preloadShort('a', async () => ({}))
  t.mock.timers.tick(61 * 60 * 1000)
  assert.equal(takePreloadedShort('a'), undefined)
})

test('a refusal is not kept for later', async () => {
  const refusal = { info: { playability_status: { status: 'LOGIN_REQUIRED' } } }
  await preloadShort('c', async () => refusal)
  assert.equal(takePreloadedShort('c'), undefined)
})

test('a preview leaves the answer for the page of the video', async () => {
  preloadShort('d', async () => ({ id: 'd' }))
  assert.deepEqual(await getPreloadedShort('d'), { id: 'd' })
  assert.deepEqual(await takePreloadedShort('d'), { id: 'd' })
  assert.equal(getPreloadedShort('d'), undefined)
})
