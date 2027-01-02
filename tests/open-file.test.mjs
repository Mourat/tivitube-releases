import assert from 'node:assert/strict'
import { test } from 'node:test'

import { openFile } from '../src/renderer/helpers/open-file.js'

const SIZE = 12_000_000

/** @returns {Promise<{ size: number, asked: string[] }>} */
async function load(t, url, answer) {
  const asked = []
  t.mock.method(globalThis, 'fetch', async (address, { method = 'GET', headers }) => {
    const part = new URL(address).searchParams.get('range') ?? headers.Range.split('=')[1]
    asked.push(`${method} ${part}`)
    return answer(...part.split('-').map(Number))
  })
  const data = await new Response(openFile({ url, contentLength: SIZE }, new AbortController().signal)).arrayBuffer()
  return { size: data.byteLength, asked }
}

test('a file of YouTube comes in parts, asked for as the player does', async (t) => {
  const { size, asked } = await load(t, 'https://r1.googlevideo.com/videoplayback?id=1', (start, end) => new Response(new Uint8Array(end - start + 1)))
  assert.equal(size, SIZE)
  assert.deepEqual(asked, ['POST 0-4999999', 'POST 5000000-9999999', 'POST 10000000-11999999'])
})

test('a refused part ends the loading with its number', async (t) => {
  await assert.rejects(load(t, 'https://r1.googlevideo.com/videoplayback?id=1', () => new Response('', { status: 403 })), /Answer 403/)
})

test('another server may send the whole file at once', async (t) => {
  const { size, asked } = await load(t, 'https://media.test/sound.m4a', () => new Response(new Uint8Array(SIZE)))
  assert.equal(size, SIZE)
  assert.deepEqual(asked, ['GET 0-4999999'])
})
