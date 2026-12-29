import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../src/renderer/helpers/api/kept-session.js', import.meta.url), 'utf8')
const { askWithSession, forgetSession, getKeptSession, isRefused, keepSession } = await import(`data:text/javascript,${encodeURIComponent(source)}`)

test('a session is kept for an hour, or until YouTube doubts it', () => {
  assert.equal(getKeptSession(), null)
  const session = { playerId: 'a' }
  keepSession(session, 0)
  assert.equal(getKeptSession(3_599_999), session)
  assert.equal(getKeptSession(3_600_000), null)
  keepSession(session, 0)
  forgetSession()
  assert.equal(getKeptSession(1), null)
})

const answer = (status, reason) => ({ info: { playability_status: { status, reason } } })
const refusal = answer('LOGIN_REQUIRED', 'Sign in to confirm you’re not a bot')

/** Answers in turn and remembers the sessions. Without a session it keeps a new one, as the real request */
function requests(...answers) {
  const sessions = []
  const request = async (session) => {
    sessions.push(session?.playerId ?? 'page')
    if (!session) { keepSession({ playerId: 'new' }) }
    const next = answers.shift()
    if (next instanceof Error) { throw next }
    return next
  }
  return { sessions, request }
}

test('a refusal of the kept session is followed by one try with a new page', async () => {
  const ok = answer('OK')
  for (const first of [refusal, new Error('410')]) {
    keepSession({ playerId: 'old' })
    const { sessions, request } = requests(first, ok)
    assert.equal(await askWithSession(request), ok)
    assert.deepEqual(sessions, ['old', 'page'])
    assert.equal(getKeptSession().playerId, 'new')
  }
})

test('a blocked address gets no more than that, and the refused page is not kept', async () => {
  keepSession({ playerId: 'old' })
  const { sessions, request } = requests(refusal, refusal)
  assert.equal(await askWithSession(request), refusal)
  assert.deepEqual(sessions, ['old', 'page'])
  assert.equal(getKeptSession(), null)
})

test('a new session of another video is used and stays', async () => {
  const old = { playerId: 'old' }
  keepSession(old)
  const sessions = []
  await askWithSession(async (session) => {
    sessions.push(session.playerId)
    if (session === old) {
      keepSession({ playerId: 'other' })
      return refusal
    }
    return answer('OK')
  })
  assert.deepEqual(sessions, ['old', 'other'])
  assert.equal(getKeptSession().playerId, 'other')
})

test('private videos and those for adults are no refusal', () => {
  assert.ok(isRefused(refusal.info.playability_status))
  assert.ok(isRefused({ status: 'LOGIN_REQUIRED', reason: 'Please sign in' }))
  for (const reason of ['Sign in to confirm your age', 'Private video', 'This video may be inappropriate for some users.']) { assert.ok(!isRefused({ status: 'LOGIN_REQUIRED', reason })) }
  assert.ok(!isRefused({ status: 'UNPLAYABLE', reason: 'Video unavailable' }))
})
