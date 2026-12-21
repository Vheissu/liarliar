import test from 'node:test'
import assert from 'node:assert/strict'
import { comparisonClips, passage } from '../src/contradictions.ts'
import { customHighlight, reelEdits, restoreReel, retime } from '../src/reel.ts'

const report = {
  transcript: [
    { start: 1.12, end: 3.3, text: 'I wanted to hold on.' },
    { start: 3.31, end: 4.13, text: 'For a decade.' },
    { start: 9.75, end: 10, text: 'I changed my mind.' },
  ],
  duration: 10,
}
const pair = { earlier: { first: 0, last: 1 }, later: { first: 2, last: 2 }, hook: 'What changed?' }

test('quote playback and vertical cut use the original passage including its qualifier', () => {
  assert.deepEqual(passage(report.transcript, pair.earlier), {
    start: 1.12,
    end: 4.13,
    text: 'I wanted to hold on. For a decade.',
  })
  const [first, last] = comparisonClips(report, pair)
  assert.deepEqual([first.part, last.part], ['Earlier', 'Later'])
  assert.deepEqual([first.startFrame, first.frames], [33, 91])
  assert.deepEqual([last.startFrame, last.frames], [270, 30])
  assert.equal(first.title, pair.hook)
  assert.notEqual(first.id, last.id)
  assert.deepEqual(comparisonClips(report, pair), [first, last])
})

test('comparison labels survive manual trims and saved highlights', () => {
  const data = { report, signals: { frames: [[0], [1], [9]] } },
    risk = { scores: [0, 44, 35] },
    behaviour = { readings: [] }
  const clips = comparisonClips(report, pair).map((item) => customHighlight(item, data, risk, behaviour))
  clips[0] = retime(clips[0], 'start', 0.25, data, risk, behaviour)
  const edits = reelEdits([], { clips, chosen: [true, true], separate: false, vertical: true }, 2)
  const restored = restoreReel([], edits, data, risk, behaviour)
  assert.deepEqual(
    restored.clips.map((c) => c.part),
    ['Earlier', 'Later'],
  )
  assert.deepEqual(
    restored.clips.map((c) => c.title),
    [pair.hook, pair.hook],
  )
  assert.equal(restored.clips[0].start, clips[0].start)
})
