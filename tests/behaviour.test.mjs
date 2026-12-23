import { test } from 'node:test'
import assert from 'node:assert/strict'
import { analyseBehaviour, focusMask, parseTimes } from '../src/behaviour.ts'

test('reads multiple timestamps with hours, seconds, decimal frames and commas', () => {
  assert.deepEqual(parseTimes('1:55, 23:05\n1:02:03.5 115 24.7'), [115, 1385, 3723.5, 24.7])
  for (const s of ['', '-3', '1:60', '1:2:99', '123abc', '1:2:3:4', '60'])
    assert.throws(() => parseTimes(s, 60))
})
function track(modify, turns = [{ speaker: 'A', start: 0, end: 12 }], fps = 25, focus = null) {
  const frames = Array.from({ length: fps * 12 }, (_, i) => {
    const t = i / fps,
      frame = [t, 115, -1, 4, 2, 0]
    modify(frame, t)
    return frame
  })
  return analyseBehaviour(frames, turns, focusMask(frames.length, focus))
}
function changes(f, t) {
  if (t >= 6 && t < 6.9) f[1] = 180
  if (t >= 7 && t < 8) f[3] = 24
}
test('a sustained deviation counts once per signal, one spike never forms a cluster', () => {
  const result = track((f, t) => {
    if (t >= 6) f[1] = 190
    if (t === 7) f[2] = 25
  })
  assert.equal(result.clusters.length, 0)
  assert.equal(result.readings[175].count, 1)
  assert.equal(result.readings[20].count, null)
})
test('the two-second window finds a pair at different frame rates', () => {
  for (const fps of [24, 25, 30, 60]) {
    const { clusters } = track(changes, undefined, fps)
    assert.equal(clusters.length, 1)
    assert.equal(clusters[0].reading.count, 2)
    assert.deepEqual(
      clusters[0].reading.signals.filter((s) => s.shifted).map((s) => s.metric),
      ['pitch', 'head'],
    )
    assert.ok(clusters[0].peak >= 7 && clusters[0].peak < 8)
  }
})
test('late movement, cuts, speaker changes and focus boundaries cannot combine signals', () => {
  assert.equal(
    track((f, t) => {
      if (t >= 6 && t < 6.6) f[1] = 170
      if (t >= 9 && t < 10) f[3] = 22
    }).clusters.length,
    0,
  )
  assert.equal(
    track((f, t) => {
      changes(f, t)
      if (t === 7) f[5] = 1
    }).clusters.length,
    0,
  )
  assert.equal(
    track(changes, [
      { speaker: 'A', start: 0, end: 7 },
      { speaker: 'B', start: 7, end: 12 },
    ]).clusters.length,
    0,
  )
  assert.equal(
    track(changes, undefined, 25, {
      ranges: [
        [0, 170],
        [175, 300],
      ],
    }).clusters.length,
    0,
  )
})
test('unlabelled speech, poor tracking and overlapping speakers do not create voice clusters', () => {
  assert.equal(track(changes, []).clusters.length, 0)
  assert.equal(
    track((f, t) => {
      changes(f, t)
      if (t > 6.8 && t < 8) f[3] = null
    }).clusters.length,
    0,
  )
  assert.equal(
    track(changes, [
      { speaker: 'A', start: 0, end: 12 },
      { speaker: 'B', start: 6.8, end: 8 },
    ]).clusters.length,
    0,
  )
})
test('a speaker’s typical range and variability govern the result', () => {
  const shifted = track((f, t) => {
    changes(f, t)
    f[1] += 35
    f[3] += 10
  })
  assert.equal(shifted.clusters[0].reading.signals[0].baseline, 150)
  const noisy = track((f, t) => {
    changes(f, t)
    if (t < 6) {
      f[1] = Math.floor(t * 4) % 2 ? 175 : 90
      f[3] = Math.floor(t * 4) % 2 ? 30 : -13
    }
  })
  assert.equal(noisy.clusters.length, 0)
})

test('a chosen baseline outlasts cuts and the first seconds of a shot', () => {
  const frames = Array.from({ length: 25 * 40 }, (_, i) => {
    const t = i / 25
    // Calm for ten seconds, then a new shot where the head sits at 30 degrees.
    return [t, 115, -1, t < 20 ? 4 : 30, 2, i === 500 ? 1 : 0]
  })
  const turns = [{ speaker: 'A', start: 0, end: 40 }]
  const mask = focusMask(frames.length, null)
  const rolling = analyseBehaviour(frames, turns, mask)
  assert.equal(rolling.readings[540].count, null, 'the rolling baseline restarts at the cut')
  assert.equal(rolling.readings[900].count, 0, 'and soon accepts the new position')
  const fixed = analyseBehaviour(frames, turns, mask, undefined, [], { start: 0, end: 10 })
  assert.equal(fixed.readings[300].count, 0)
  const shift = fixed.readings[900].signals.find((s) => s.metric === 'head')
  assert.ok(shift.shifted && shift.baseline === 4)
  assert.equal(fixed.readings[900].since, 0)
  assert.deepEqual(fixed.baseline, { start: 0, end: 10 })
})
