import assert from 'node:assert/strict'
import { test } from 'node:test'

import { loudnessGain } from '../src/renderer/helpers/player/sound.js'

const near = (value, expected) => assert.ok(Math.abs(value - expected) < 0.01, `${value} is not ${expected}`)

test('videos of different loudness get the same level', () => {
  near(loudnessGain(6), 0.5)
  near(loudnessGain(0), 1)
  near(loudnessGain(-6), 2)
})

test('a very quiet video is not lifted without a limit', () => {
  near(loudnessGain(-30), 3.16)
})

test('a video without the number stays as it is', () => {
  assert.equal(loudnessGain(undefined), 1)
})
