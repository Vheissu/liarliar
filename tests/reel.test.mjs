import test from 'node:test'
import assert from 'node:assert/strict'
import { highlights, fps } from '../src/reel.ts'

function plan(peaks, transcript = [], focus = null) {
  const frames = Array.from({ length: 1000 }, (_, i) => [i * 0.05])
  const scores = new Int16Array(1000).fill(0)
  for (const [n, i] of peaks.entries()) scores[i] = 90 - n
  return highlights(
    { signals: { frames }, report: { duration: 50, transcript } },
    { scores, peaks, drivers: [] },
    { readings: [] },
    focus,
  )
}
test('rank-order clips do not overlap and preserve each peak on the output frame grid', () => {
  const clips = plan([800, 100, 105, 240, 370, 530, 660])
  assert.equal(clips.length, 5)
  assert.deepEqual(
    clips.map((c) => c.peak),
    [40, 5, 12, 18.5, 26.5],
  )
  for (const c of clips) {
    assert.ok(c.scores[Math.round((c.peak - c.start) * fps)] >= 85)
    assert.equal(c.scores.length, c.shifts.length)
  }
})
test('use caption boundaries and keep clips inside selected appearances', () => {
  const segs = [
    { start: 1, end: 3, text: 'Ready?' },
    { start: 3, end: 7, text: 'I think so.' },
  ]
  const [clip] = plan([100], segs)
  assert.equal(clip.start, 3)
  assert.equal(clip.scores.length, 4 * fps)
  const focused = plan([100, 500], segs, { ranges: [[80, 121]] })
  assert.equal(focused.length, 1)
  assert.equal(focused[0].start, 4)
  assert.ok(focused[0].start + focused[0].scores.length / fps <= 6.05)
  assert.deepEqual(plan([], segs), [])
})
