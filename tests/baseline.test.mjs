import test from 'node:test'
import assert from 'node:assert/strict'
import { blinkTimes, calmStretch, compareProfiles, profile, validBaseline } from '../src/baseline.ts'

// time, pitch, eyes, yaw, body, cut, wrists ×2, shoulders ×2, hand, pitch, lids, lips, jaw
const track = (seconds, modify = () => {}) =>
  Array.from({ length: seconds * 25 }, (_, i) => {
    const t = i / 25
    const f = [t, 120, 0, 0, 5, 0, 20, 10, 0, 0, 90, 0, 0.05, 0.1, 0.05 + 0.05 * Math.sin(t * 9)]
    modify(f, t, i)
    return f
  })
const blink = (f, t, every, from = 0) => {
  if (t >= from && t > 0.5 && t % every < 0.16) f[12] = 0.7
}
const runs = (frames) => new Int32Array(frames.length).fill(1)

test('blinks need a full close and reopen', () => {
  const frames = track(12, (f, t) => blink(f, t, 3))
  assert.equal(blinkTimes(frames).length, 3)
  // A long squint and a closure that runs off the end are not blinks.
  assert.equal(blinkTimes(track(6, (f, t) => t > 2 && t < 4 && (f[12] = 0.8))).length, 0)
  assert.equal(blinkTimes(track(3, (f, t) => t > 2.9 && (f[12] = 0.8))).length, 0)
})

test('a profile measures rates, not totals', () => {
  const frames = track(40, (f, t) => {
    blink(f, t, 4)
    // The head sweeps back and forth at ten degrees a second.
    f[3] = 10 * Math.abs((t % 2) - 1)
  })
  const short = profile(frames, runs(frames), { start: 4, end: 16 })
  const long = profile(frames, runs(frames), { start: 0, end: 39 })
  assert.ok(Math.abs(short.head - 10) < 2 && Math.abs(long.head - 10) < 2)
  assert.ok(Math.abs(long.blinks - 14) < 2)
  assert.equal(long.pitch, 120)
  assert.equal(long.hands, 20)
})

test('landmark jitter does not read as movement, and lost tracking reads as nothing', () => {
  // One degree of flicker would add up to fifty degrees a second.
  const frames = track(20, (f, _t, i) => (f[3] = i % 2 ? 1 : -1))
  assert.ok(profile(frames, runs(frames), { start: 0, end: 19 }).head < 3)
  const lost = profile(frames, new Int32Array(frames.length), { start: 0, end: 19 })
  assert.deepEqual(Object.values(lost), [null, null, null, null, null, null])
})

test('small changes stay quiet, and a still baseline cannot explode a ratio', () => {
  const usual = { pitch: 120, blinks: 12, gaze: 4, head: 0.1, body: 5, hands: null }
  const find = (now, m) => compareProfiles({ ...usual, ...now }, usual).find((c) => c.measure === m)
  assert.equal(find({ pitch: 126 }, 'pitch').notable, false)
  assert.equal(find({ pitch: 150 }, 'pitch').notable, true)
  assert.equal(find({ blinks: 30 }, 'blinks').notable, true)
  assert.equal(find({ blinks: 3 }, 'blinks').notable, true)
  assert.ok(find({ head: 6 }, 'head').ratio <= 2)
  assert.equal(find({}, 'hands'), undefined)
})

test('the suggestion avoids tells, silence and other shots', () => {
  const frames = track(90, (f, t) => {
    if (t < 30) f[1] = null
  })
  const shots = Int32Array.from(frames, (f) => (f[0] < 30 ? 1 : 2))
  const readings = frames.map(() => ({ count: 0 }))
  const tells = [{ group: 'Eyes', start: 33, end: 34 }]
  const range = calmStretch(frames, { runs: shots, readings }, tells)
  assert.ok(range.start >= 34 && range.start < 37, String(range.start))
  assert.ok(Math.abs(range.end - range.start - 20) < 0.1)
  // Nobody speaks, so there is nothing to learn from.
  const mute = track(40, (f) => (f[1] = null))
  assert.equal(calmStretch(mute, { runs: runs(mute), readings }, []), null)
})

test('a baseline needs a sensible length', () => {
  assert.deepEqual(validBaseline({ start: 3, end: 33 }, 60), { start: 3, end: 33 })
  assert.throws(() => validBaseline({ start: 3, end: 6 }, 60), /at least 5/)
  assert.throws(() => validBaseline({ start: 9, end: 6 }, 60), /after the start/)
  assert.throws(() => validBaseline({ start: 0, end: 200 }, 400), /three minutes/)
  assert.throws(() => validBaseline({ start: 50, end: 70 }, 60), /within the video/)
})
