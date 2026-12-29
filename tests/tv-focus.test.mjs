import assert from 'node:assert/strict'
import test from 'node:test'

import { followRemote, step } from '../src/tv/focus.js'

test('a row moves only to the sides and a column only up and down', () => {
  assert.equal(step('row', 0, 1, 3, 'right'), 2)
  assert.equal(step('row', 0, 2, 3, 'right'), -1)
  assert.equal(step('row', 0, 0, 3, 'left'), -1)
  assert.equal(step('row', 0, 1, 3, 'down'), -1)
  assert.equal(step('column', 0, 1, 3, 'up'), 0)
  assert.equal(step('column', 0, 1, 3, 'left'), -1)
})

test('a grid keeps its lines, and a short last line can still be reached', () => {
  // 0 1 2 / 3 4 5 / 6
  assert.equal(step('grid', 3, 2, 7, 'right'), -1)
  assert.equal(step('grid', 3, 3, 7, 'left'), -1)
  assert.equal(step('grid', 3, 5, 7, 'down'), 6)
  assert.equal(step('grid', 3, 6, 7, 'down'), -1)
  assert.equal(step('grid', 3, 4, 7, 'up'), 1)
  assert.ok(step('grid', 3, 1, 7, 'up') < 0)
})

test('a held OK opens the menu of a card and does not press what is in the menu', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const clicks = []
  const button = (name, onLongPress) => ({ matches: () => true, click: () => clicks.push(name), dispatchEvent: onLongPress })
  const option = button('option', () => true)
  const card = button('card', (event) => {
    event.preventDefault()
    document.activeElement = option
    return !event.defaultPrevented
  })
  globalThis.window = new EventTarget()
  globalThis.document = Object.assign(new EventTarget(), { activeElement: card })
  t.after(() => { delete globalThis.window; delete globalThis.document })
  // As the web view of Android: `repeat` is false for a held key too
  const send = (type) => window.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { key: 'Enter' }))
  followRemote()

  send('keydown')
  for (let time = 0; time < 1500; time += 50) {
    t.mock.timers.tick(50)
    send('keydown')
  }
  send('keyup')
  assert.deepEqual(clicks, [])

  send('keydown')
  send('keyup')
  assert.deepEqual(clicks, ['option'])
})
