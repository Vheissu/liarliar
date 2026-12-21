import { test } from 'node:test'
import assert from 'node:assert/strict'
import { combinations, patterns } from '../src/combinations.ts'

const frames = Array.from({ length: 300 }, (_, i) => [i / 20])
const runs = new Int32Array(frames.length).fill(1)
const event = (kind, at, width = 0.3) => ({ kind, start: at - width, end: at + width, at })
const scan = (tells, seconds = 2, ids = runs) => combinations(tells, frames, ids, seconds)
test('windows slide across time boundaries without chaining or duplicates', () => {
  const events = [event('touch', 1.9), event('lips', 2.1), event('pitch', 3.9), event('burst', 5.1)]
  const found = scan(events)
  assert.deepEqual(
    found.map((c) => c.tells.map((t) => t.kind)),
    [
      ['touch', 'lips', 'pitch'],
      ['pitch', 'burst'],
    ],
  )
  assert.equal(scan(events, 4).length, 1)
  assert.equal(scan(events, 4)[0].tells.length, 4)
  assert.equal(scan(events, 0).length, 1)
})
test('overlap requires a common interval, including for irregular and nested detections', () => {
  const items = [event('tilt', 2, 1), event('closure', 3.3, 0.6), event('pitch', 3.6, 0.35)]
  const pairs = scan(items, 0)
  assert.equal(pairs.length, 2)
  assert.ok(Math.abs(pairs[0].overlap - 0.3) < 1e-6)
  assert.ok(pairs[0].at > 2.7 && pairs[0].at < 3)
  assert.equal(scan(items)[0].overlap, 0)
  assert.equal(scan([event('nod', 1, 0.5), event('pitch', 2, 0.5)], 0).length, 0)
  assert.equal(scan([{ ...event('gaze', 2), gaze: { onset: 2 } }, event('brow', 1.8, 0.1)], 0).length, 0)
  assert.equal(scan([event('pause', 2), event('brow', 2.15, 0.1)], 0).length, 0)
})
test('focus, cuts and repeated labels cannot manufacture combinations', () => {
  const items = [event('rebound', 2), event('burst', 2.2), event('closure', 2.4)]
  assert.deepEqual(scan(items), [])
  items.push(event('shrug', 2.5))
  assert.equal(scan(items)[0].tells.length, 2)
  for (const id of [0, 2]) assert.deepEqual(scan(items, 4, new Int32Array(300).fill(1).fill(id, 50)), [])
  assert.deepEqual(scan([]), [])
})
test('direction and overlap are required for the relevant research patterns', () => {
  for (const [one, two, key] of [
    ['tilt', 'shrug', 'shrug'],
    ['nod', 'closure', 'nod'],
    ['brow', 'pitch', 'browPitch'],
    ['rhythm', 'pitch', 'beat'],
    ['touch', 'pause', 'pause'],
    ['tilt', 'burst', 'blinkHead'],
  ]) {
    assert.deepEqual(scan([event(one, 1), event(two, 1.2)])[0].patterns, [key])
    assert.deepEqual(scan([event(one, 1), event(two, 2)])[0].patterns, [])
  }
  for (const [one, two, key] of [
    ['furrow', 'shake', 'furrow'],
    ['lips', 'touch', 'touch'],
  ]) {
    assert.deepEqual(scan([event(one, 1), event(two, 2)])[0].patterns, [key])
    assert.deepEqual(scan([event(two, 1), event(one, 2)])[0].patterns, [])
  }
  assert.deepEqual(scan([event('smile', 1), event('brow', 2)])[0].patterns, ['smile'])
  assert.deepEqual(
    scan([{ ...event('gaze', 1), gaze: { returned: true } }, event('burst', 2)])[0].patterns,
    ['gaze'],
  )
  assert.deepEqual(scan([event('away', 1), event('burst', 2)])[0].patterns, [])
  assert.deepEqual(scan([event('burst', 1), event('quiet', 2)])[0].patterns, ['blinkHands'])
  assert.ok(Object.values(patterns).every((p) => p.url.startsWith('https://')))
})
