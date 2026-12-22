import test from 'node:test'
import assert from 'node:assert/strict'
import { discoveryClips } from '../src/discovery.ts'
import { customHighlight, reelEdits, restoreReel, retime } from '../src/reel.ts'

const report = {
  transcript: [
    { start: 0.12, end: 3.15, text: 'When did you decide?' },
    { start: 3.91, end: 6.72, text: 'We have been thinking about it.' },
    { start: 6.73, end: 10.19, text: 'For quite a long time.' },
  ],
  duration: 10.19,
}
const exchange = {
  question: { first: 0, last: 0 },
  reply: { first: 1, last: 2 },
  hook: 'Was there a turning point?',
}
const moment = { passage: { first: 0, last: 2 }, hook: 'The decision' }

test('the question and reply preserve the pause, with no duplicated or missing frames', () => {
  const [a, b] = discoveryClips(report, exchange)
  const [clip] = discoveryClips(report, moment)
  assert.equal(a.startFrame, clip.startFrame)
  assert.equal(a.startFrame + a.frames, b.startFrame)
  assert.equal(b.startFrame, Math.round(3.91 * 30))
  assert.equal(a.frames + b.frames, clip.frames)
  assert.equal(b.startFrame + b.frames, Math.floor(report.duration * 30))
  assert.deepEqual([a.part, b.part, clip.part], ['Question', 'Reply', 'Moment'])
  assert.equal(new Set([a.id, b.id, clip.id]).size, 3)
  assert.deepEqual(discoveryClips(report, exchange), [a, b])
})

test('discovery roles, IDs and edited hooks survive reload and retiming', () => {
  const data = { report, signals: { frames: [[0], [3.91]] } },
    risk = { scores: [-1, 70] },
    behaviour = { readings: [] }
  const clips = [...discoveryClips(report, moment), ...discoveryClips(report, exchange)].map((item) =>
    customHighlight(item, data, risk, behaviour),
  )
  clips[0] = retime({ ...clips[0], title: 'My own hook' }, 'start', 1, data, risk, behaviour)
  const draft = { clips, chosen: [true, false, false], vertical: true, separate: false }
  const edits = reelEdits([], draft, 2)
  const restored = restoreReel([], edits, data, risk, behaviour)
  assert.deepEqual(
    restored.clips.map((c) => c.part),
    ['Moment', 'Question', 'Reply'],
  )
  assert.deepEqual(
    restored.clips.map((c) => c.customId),
    clips.map((c) => c.customId),
  )
  assert.equal(restored.clips[0].title, 'My own hook')
  assert.equal(restored.clips[0].start, 1)
  assert.deepEqual(restored.chosen, draft.chosen)
})

test('unusable transcript timestamps do not block reviewing other findings', () => {
  const truncated = { ...report, duration: 1 }
  assert.deepEqual(discoveryClips(truncated, exchange), [])
  assert.deepEqual(discoveryClips(truncated, moment), [])
})
