import assert from 'node:assert/strict'
import { mock, test } from 'node:test'

import { preparedVideos, prepareVideo, takePreparedVideo } from '../src/renderer/helpers/prepare-video.js'

mock.timers.enable({ apis: ['setTimeout'] })

const answer = (status, start) => async () => ({ video: { info: { playability_status: { status, reason: 'No' } } }, start })

test('a video is ready when its start is there, and is given once', async () => {
  let finish
  const prepared = prepareVideo('a', answer('OK', new Promise(resolve => { finish = resolve })))
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(preparedVideos.get('a').isReady, false)
  finish()
  await prepared
  assert.equal(preparedVideos.get('a').isReady, true)
  assert.equal((await takePreparedVideo('a')).info.playability_status.status, 'OK')
  assert.equal(takePreparedVideo('a'), undefined)
})

test('a video opened before it is ready does not come back', async () => {
  let finish
  const prepared = prepareVideo('b', answer('OK', new Promise(resolve => { finish = resolve })))
  assert.ok(takePreparedVideo('b'))
  finish()
  await prepared
  assert.equal(preparedVideos.has('b'), false)
})

test('a refusal is not kept', async () => {
  await assert.rejects(prepareVideo('c', answer('LOGIN_REQUIRED')), /No/)
  await assert.rejects(prepareVideo('c', async () => { throw new Error('offline') }), /offline/)
  assert.equal(preparedVideos.size, 0)
})

test('one request for a video, and three videos at most', async () => {
  let requests = 0
  const load = () => { requests++; return answer('OK')() }
  for (const id of ['1', '2', '2', '3', '4']) { await prepareVideo(id, load) }
  assert.equal(requests, 4)
  assert.deepEqual([...preparedVideos.keys()], ['2', '3', '4'])

  mock.timers.tick(60 * 60 * 1000)
  assert.equal(preparedVideos.size, 0)
})
