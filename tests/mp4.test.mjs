import assert from 'node:assert/strict'
import { test } from 'node:test'

import { joinTracks } from '../src/renderer/helpers/player/mp4.js'

const u32 = (...numbers) => numbers.flatMap(n => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255])
const box = (type, ...content) => {
  const body = content.flat()
  return [...u32(body.length + 8), ...Buffer.from(type), ...body]
}

const header = (timescale) => [
  ...box('ftyp', u32(1, 2)),
  ...box('moov',
    box('mvhd', u32(0, 0, 0, 2)),
    box('trak',
      box('tkhd', u32(0, 0, 0, 1)),
      box('mdia', box('mdhd', u32(0, 0, 0, timescale)))),
    box('mvex', box('trex', u32(0, 1, 1)))),
  ...box('sidx', u32(0, 0))
]
const fragment = (time, ...data) => [
  ...box('moof', box('mfhd', u32(0, 9)), box('traf', box('tfhd', u32(0x020000, 1)), box('tfdt', u32(0, time)))),
  ...box('mdat', data)
]

/** Pieces of 7 bytes: a box never ends where a piece ends */
const stream = (...parts) => {
  const data = Uint8Array.from(parts.flat())
  return ReadableStream.from(Array.from({ length: Math.ceil(data.length / 7) }, (_, i) => data.slice(i * 7, i * 7 + 7)))
}

const u32At = (data, position) => Buffer.from(data).readUInt32BE(position)

test('joins two tracks in the order of time', async () => {
  // The video counts 10 per second, the audio 1000
  const parts = await Array.fromAsync(joinTracks(
    stream(header(10), fragment(0, 1), fragment(50, 2)),
    stream(header(1000), fragment(0, 3), fragment(4000, 4), fragment(9000, 5))
  ))
  const types = parts.map(part => Buffer.from(part.subarray(4, 8)).toString())
  assert.deepEqual(types, ['ftyp', 'moov', ...Array(5).fill(['moof', 'mdat']).flat()])

  const moov = Buffer.from(parts[1])
  assert.equal(moov.readUInt32BE(0), moov.length)
  assert.equal(moov.toString('latin1').split('trak').length, 3)
  assert.equal(moov.toString('latin1').split('trex').length, 3)

  const fragments = parts.filter((_, i) => types[i] === 'moof')
  assert.deepEqual(parts.filter((_, i) => types[i] === 'mdat').map(part => part[8]), [1, 3, 4, 2, 5])
  // mfhd: the number of the fragment, tfhd: the number of the track
  assert.deepEqual(fragments.map(part => u32At(part, 20)), [1, 2, 3, 4, 5])
  assert.deepEqual(fragments.map(part => u32At(part, 44)), [1, 2, 2, 1, 2])
})

test('refuses a stream that ended in the middle', async () => {
  await assert.rejects(Array.fromAsync(joinTracks(
    stream(header(10), fragment(0, 1).slice(0, -1)),
    stream(header(1000), fragment(0, 3))
  )), /ended in the middle/)
})
