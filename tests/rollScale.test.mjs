import test from 'node:test'
import assert from 'node:assert/strict'
import { clampZoom, loudness, peaks, roomyFlags, ticks, tickStep, zoomAround } from '../src/rollScale.ts'

test('labels fall on round times and stay on the paper', () => {
  // Fifty-six minutes across 1,180 pixels.
  assert.equal(tickStep(3381, 1180), 300)
  assert.deepEqual(ticks(3381, 300).slice(-2), [2700, 3000])
  assert.equal(tickStep(32.3, 1180), 5)
  assert.deepEqual(ticks(0.8, 1), [0])
})

test('zooming keeps the moment under the pointer', () => {
  const width = 1000,
    x = 300
  const scroll = zoomAround(2, 4, 500, x, width)
  assert.equal((500 + x) / 2, (scroll + x) / 4)
  // At the edges the paper stops instead of leaving a gap.
  assert.equal(zoomAround(4, 1, 2000, x, width), 0)
  assert.equal(clampZoom(0.2, 60), 1)
  assert.equal(clampZoom(99, 60), 6)
  assert.equal(clampZoom(99, 4), 1)
})

test('a spike shorter than a pixel still shows, and gaps stay blank', () => {
  const frames = Array.from({ length: 1000 }, (_, i) => [i / 25])
  const scores = Array(1000).fill(3)
  scores[512] = 90
  scores.fill(-1, 800)
  const columns = peaks(scores, frames, 0, 40, 100)
  assert.equal(columns[51], 512)
  assert.equal(columns[99], -1)
  assert.ok(columns.slice(0, 79).every((i) => i >= 0))
  // Zoomed past the frame rate, a column repeats the frame on screen.
  const close = peaks(scores, frames, 20.48, 0.2, 50)
  assert.equal(close[0], 512)
  assert.equal(close[5], 512)
  assert.equal(close[49], 516)
})

test('question flags drop their numbers before they collide', () => {
  assert.deepEqual([...roomyFlags([0, 1, 30, 31, 60], 2)], [0, 2, 4])
  assert.equal(roomyFlags([0, 1, 30, 31, 60], 40).size, 5)
})

test('quiet and loud stretches stay apart after averaging', () => {
  // Speech and pauses alternate too fast to see. Halfway through it gets louder.
  const wave = Array.from({ length: 4000 }, (_, i) => (i % 2 ? 0 : i < 2000 ? 40 : 80))
  const [quiet, loud] = loudness(wave, 40)
  assert.equal(quiet, 20)
  assert.equal(loud, 40)
  // An even recording isn’t stretched into drama.
  const [low, high] = loudness(Array(4000).fill(50), 40)
  assert.equal(high, 50)
  assert.equal(low, 30)
  // Zoomed in, the bars show the samples themselves.
  assert.deepEqual(loudness(wave, 0.5), [0, 100])
  assert.deepEqual(loudness([], 4), [0, 100])
  assert.deepEqual(loudness(Array(400).fill(0), 10), [0, 1])
})
