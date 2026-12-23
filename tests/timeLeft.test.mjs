import test from 'node:test'
import assert from 'node:assert/strict'
import { roughly, secondsLeft, track } from '../src/timeLeft.ts'

test('time left follows the recent pace', () => {
  let samples = []
  // A slow minute at half a percent a second, then two percent a second.
  for (let t = 0; t <= 60; t += 2) samples = track(samples, { time: t, progress: 10 + t / 2 })
  assert.equal(Math.round(secondsLeft(samples, 60)), 120)
  for (let t = 62; t <= 110; t += 2) samples = track(samples, { time: t, progress: 40 + (t - 60) * 0.8 })
  const left = secondsLeft(samples, 110)
  assert.ok(left > 22 && left < 30, String(left))
  // The countdown keeps moving between updates.
  assert.equal(Math.round(left - secondsLeft(samples, 115)), 5)
})

test('no guess without enough to go on, and a new job starts over', () => {
  assert.equal(secondsLeft([], 0), null)
  let samples = track([], { time: 0, progress: 20 })
  samples = track(samples, { time: 1, progress: 22 })
  assert.equal(secondsLeft(samples, 1), null)
  assert.deepEqual(track(samples, { time: 9, progress: 10 }), [{ time: 9, progress: 10 }])
})

test('estimates read as estimates', () => {
  assert.equal(roughly(5), 'A few seconds left')
  assert.equal(roughly(40), 'Less than a minute left')
  assert.equal(roughly(62), 'About 1 minute left')
  assert.equal(roughly(400), 'About 7 minutes left')
})
