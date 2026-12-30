import assert from 'node:assert/strict'
import test from 'node:test'

import { adaptQuality, createSpeedMeter } from '../src/renderer/helpers/player/adapt-quality.js'

const levels = [[144, 0.2], [360, 0.7], [480, 1.2], [720, 2.3], [1080, 4.5], [2160, 20]].map(([quality, mbit]) => ({ quality, bandwidth: mbit * 1e6 }))
const adapt = state => adaptQuality({ levels, current: 1080, wanted: 1080, speed: 50e6, ahead: 60, left: 1000, since: 60, failed: 0, ...state })

test('goes down to the best quality that the connection carries', () => {
  assert.equal(adapt({ ahead: 3, speed: 3.2e6 }), 720)
  assert.equal(adapt({ ahead: 3, speed: 1e6 }), 360)
  assert.equal(adapt({ ahead: 0, speed: 0.05e6 }), 144)
})

test('stays while the video keeps up, just started, waits for the server, or has no connection', () => {
  assert.equal(adapt({ ahead: 30, speed: 1e6 }), null)
  assert.equal(adapt({ ahead: 3, speed: 1e6, since: 2 }), null)
  assert.equal(adapt({ ahead: 0, speed: 20e6 }), null)
  assert.equal(adapt({ ahead: 0, speed: null }), null)
  assert.equal(adapt({ ahead: 3, left: 3.5, speed: 1e6 }), null)
})

test('goes back up, and never above the choice of the user', () => {
  assert.equal(adapt({ current: 360, speed: 50e6, ahead: 25, since: 25 }), 1080)
  assert.equal(adapt({ current: 360, speed: 3.2e6, ahead: 25, since: 25 }), 720)
  assert.equal(adapt({ current: 1080 }), null)
  assert.equal(adapt({ current: 360, speed: 50e6, ahead: 25, since: 25, failed: 1 }), null)
})

test('tries one step when the speed is not clear, more rarely after failures', () => {
  assert.equal(adapt({ current: 360, speed: 0.8e6 }), 480)
  assert.equal(adapt({ current: 360, speed: null }), 480)
  assert.equal(adapt({ current: 360, speed: null, failed: 2 }), null)
  assert.equal(adapt({ current: 360, speed: null, failed: 2, since: 240 }), 480)
})

test('the speed counts only the time of loading', () => {
  let time = 0
  const meter = createSpeedMeter(() => time)
  assert.equal(meter.speed(), null)
  meter.start(); time += 1000; meter.received(250000); meter.stop()
  time += 20000
  assert.equal(meter.speed(), 2e6)
  meter.start(); time += 1000
  assert.equal(meter.speed(), 1e6)
  meter.received(0); time += 3000; meter.received(75000)
  assert.equal(meter.speed(), 0.15e6, 'the last seconds were slower')
  time += 20000
  assert.equal(meter.speed(), null)
})

test('a slow time long ago does not count any more', () => {
  let time = 0
  const meter = createSpeedMeter(() => time)
  meter.start(); time += 8000; meter.received(1e6); meter.stop()
  time += 40000
  meter.start(); time += 500; meter.received(1e6); meter.stop()
  assert.equal(meter.speed(), 16e6)
})
