import test from 'node:test'
import assert from 'node:assert/strict'
import { scoreRisk, breakdown } from '../src/risk.ts'

const frames = Array.from({ length: 320 }, (_, i) => [i / 20])
const event = (kind, at, group = 'Body', width = 0.4) => ({
  kind,
  at,
  group,
  start: at - width,
  end: at + width,
})
function score(tells, seconds = 2, runs = new Int32Array(frames.length).fill(1), count = 0) {
  return scoreRisk(frames, { runs, readings: frames.map(() => ({ count })) }, tells, seconds)
}

test('single tells build, hold and fade, with no score outside focus or across a cut', () => {
  const runs = new Int32Array(320).fill(1).fill(0, 85, 88).fill(2, 88)
  const cues = [event('lips', 3)]
  const r = score(cues, 2, runs)
  assert.deepEqual(
    [40, 56, 60, 68, 78, 85, 88].map((i) => r.scores[i]),
    [0, 6, 12, 12, 9, -1, 0],
  )
  assert.equal(r.peaks[0], 60)
  assert.equal(score(cues).scores[108], 0)
  assert.deepEqual(score([]).peaks, [])
  assert.equal(score([], 2, runs, 3).scores[20], 12)
})
test('count each family once, reward matched patterns and keep explanations additive', () => {
  const three = [event('burst', 3, 'Eyes'), event('shrug', 3.15), event('quiet', 3.3)]
  const r = score(three, 2, undefined, 2)
  const i = r.peaks[0]
  assert.equal(r.scores[i], 82)
  assert.deepEqual(r.drivers[i].patterns, ['blinkHands'])
  const repeated = score([...three, event('rebound', 3.1, 'Eyes')], 2, undefined, 2)
  assert.equal(Math.max(...repeated.scores), 82)
  for (const [i, value] of r.scores.entries()) {
    assert.equal(
      Object.values(breakdown(r, i, 2)).reduce((a, b) => a + b, 0),
      value,
    )
  }
})
test('sequences peak on the final tell and larger windows preserve nearer peaks', () => {
  const moments = [event('lips', 2, 'Face'), event('touch', 3.5, 'Face'), event('tilt', 5.7)]
  const [overlap, short, long] = [0, 2, 4].map((w) => score(moments, w))
  assert.equal(Math.max(...overlap.scores), 12)
  assert.equal(short.scores[70], 38)
  assert.equal(short.scores[40], 12)
  assert.ok(long.scores[114] > 38)
  assert.ok(short.scores.every((v, i) => v <= long.scores[i]))
})
test('agreement adds nothing and a speaker change suppresses the mismatch bonus', () => {
  const shake = event('shake', 3, 'Mismatch')
  assert.equal(score([shake]).scores[60], 24)
  assert.equal(score([{ ...shake, voiceChange: true }]).scores[60], 12)
  assert.equal(score([event('nod', 3, 'In sync')]).scores[60], 0)
})
test('ranking separates local peaks, handles gaps and caps the meter at 100', () => {
  const list = ['quiet', 'shrug', 'touch', 'burst', 'tilt', 'smile'].map((k) => event(k, 7))
  const r = score([event('lips', 1), event('pitch', 5), ...list, event('lips', 14)])
  assert.equal(r.scores[140], 100)
  assert.deepEqual(
    r.peaks.map((i) => frames[i][0]),
    [7, 1, 14],
  )
  assert.equal(
    Object.values(breakdown(r, 140, 0)).reduce((a, b) => a + b, 0),
    100,
  )
})
