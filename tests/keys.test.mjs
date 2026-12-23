import test from 'node:test'
import assert from 'node:assert/strict'
import { keyAction, shortcuts } from '../src/keys.ts'

test('a clicked control hands Space back to the video, a tabbed one keeps it', () => {
  assert.deepEqual(keyAction(' ', false, 'page'), { do: 'toggle' })
  assert.equal(keyAction(' ', false, 'control'), null)
  // Letters never press a button, so they work from either.
  assert.deepEqual(keyAction('n', false, 'control'), { do: 'tell', by: 1 })
})

test('text fields keep every key', () => {
  for (const key of [' ', 'k', 'ArrowLeft', ',', '?']) assert.equal(keyAction(key, false, 'text'), null)
})

test('arrows skip five seconds, or one with Shift', () => {
  assert.deepEqual(keyAction('ArrowRight', false, 'page'), { do: 'skip', by: 5 })
  assert.deepEqual(keyAction('ArrowLeft', true, 'page'), { do: 'skip', by: -1 })
})

test('every listed shortcut does something, with or without caps lock', () => {
  const names = { Space: ' ', '←': 'ArrowLeft', '→': 'ArrowRight' }
  for (const { label, keys } of shortcuts)
    for (const name of keys) {
      const key = name.replace('Shift ', '')
      assert.ok(keyAction(names[key] ?? key, name.startsWith('Shift '), 'page'), label)
    }
  assert.deepEqual(keyAction('M', false, 'page'), keyAction('m', false, 'page'))
  assert.equal(keyAction('x', false, 'page'), null)
})
