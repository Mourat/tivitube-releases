import assert from 'node:assert/strict'
import { test } from 'node:test'

import { encodePeaks, findPeaks, RATE } from '../src/android/music/fingerprint.js'

/** Short tones of 1000 Hz, one in a second */
const beeps = Int16Array.from({ length: 4 * RATE }, (_, i) => i % RATE < 1600 ? 12000 * Math.sin(2 * Math.PI * 1000 * i / RATE) : 0)

test('a tone gives peaks at its own height', () => {
  const [low, middle, high, highest] = findPeaks(beeps)
  assert.ok(middle.some(({ bin }) => Math.abs(bin * RATE / 2 / 1024 / 64 - 1000) < 2))
  assert.ok(middle.length >= 3 && middle.length > low.length + high.length + highest.length - middle.length)
})

test('silence has no peaks', () => {
  assert.deepEqual(findPeaks(new Int16Array(RATE)), [[], [], [], []])
})

test('the form that Shazam reads', () => {
  const bytes = encodePeaks([[{ pass: 1, loudness: 100, bin: 30 }, { pass: 300, loudness: 200, bin: 40 }], [], [], []], 3 * RATE)
  const view = new DataView(bytes.buffer)
  assert.equal(bytes.length % 4, 0)
  assert.equal(view.getUint32(0, true), 0xCAFE2580)
  assert.equal(view.getUint32(8, true), bytes.length - 48)
  assert.equal(view.getUint32(40, true), 3 * RATE + 3840)
  assert.equal(view.getUint32(56, true), 0x60030040)
  // A long pause takes a number of its own
  assert.deepEqual([...bytes.subarray(60, 64 + 15)], [15, 0, 0, 0, 1, 100, 0, 30, 0, 255, 44, 1, 0, 0, 0, 200, 0, 40, 0])
})
