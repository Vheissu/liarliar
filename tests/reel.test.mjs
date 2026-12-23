import test from 'node:test'
import assert from 'node:assert/strict'
import {
  clipKey,
  moveHighlight,
  customHighlight,
  customRange,
  highlights,
  fps,
  clipEnd,
  retime,
  adjacentLine,
  restoreReel,
  reelEdits,
} from '../src/reel.ts'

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

test('manual edits resample the source, including gaps, and keep the peak on a frame', () => {
  const frames = [[0], [1.1], [2.23], [3.21], [4.78], [7.5]]
  const data = { signals: { frames }, report: { duration: 10, transcript: [] } }
  const risk = { scores: [-1, 6, 39, 87, 42, -1], peaks: [3], drivers: [] }
  const behaviour = { readings: frames.map((_, i) => ({ count: i % 5 })) }
  const [original] = highlights(data, risk, behaviour, null)
  const longer = retime(original, 'start', 0, data, risk, behaviour)
  const clip = retime(longer, 'end', 10, data, risk, behaviour)
  assert.ok(clip.start >= 0 && clip.start < 1 / fps)
  assert.ok(clipEnd(clip) <= 10 && clipEnd(clip) > 10 - 1 / fps)
  assert.ok(clip.start < original.start && clipEnd(clip) > clipEnd(original))
  assert.equal(clip.peak, original.peak)
  const peak = Math.round((clip.peak - clip.start) * fps)
  assert.equal(clip.scores[peak], 87)
  assert.equal(clip.scores[peak - 1], 39)
  assert.equal(clip.shifts[peak], 3)
  assert.equal(clip.shifts[0], -1)
  assert.equal(clip.scores.at(-1), -1)
  assert.equal(clip.scores.length, clip.shifts.length)
})

test('edits stay within one to sixty seconds and always include the peak', () => {
  const [clip] = plan([500])
  const edit = (c, edge, t) =>
    retime(
      c,
      edge,
      t,
      { report: { duration: 120 }, signals: { frames: [[0]] } },
      { scores: [50] },
      { readings: [] },
    )
  const early = edit(clip, 'start', -8)
  assert.equal(early.start, 0)
  assert.equal(edit(early, 'end', 100).scores.length, 60 * fps)
  const late = edit(clip, 'start', 100)
  assert.equal(late.start, clip.peak)
  assert.equal(edit(late, 'end', 1).scores.length, fps)
  const cut = edit(clip, 'end', 0)
  assert.ok(Math.abs(clipEnd(cut) - clip.peak - 1 / fps) < 1e-6)
  assert.equal(edit(cut, 'start', 100).scores.length, fps)
})

test('adding dialogue covers the whole line and skips sub-frame rounding at both ends', () => {
  const [clip] = plan([100], [{ start: 3, end: 7, text: 'Current.' }])
  const lines = [
    { start: 1.34, end: 2.97, text: 'Earlier.' },
    { start: 2.99, end: 7.02, text: 'Current.' },
    { start: 7.02, end: 8.01, text: 'Later.' },
  ]
  assert.ok(adjacentLine(clip, lines, 'start').time <= 1.34)
  assert.ok(adjacentLine(clip, lines, 'end').time >= 8.01)
  assert.equal(adjacentLine(clip, [], 'end'), undefined)
})

test('restore cuts and selection by peak after reordering, using current measurements', () => {
  const initial = plan([800, 100, 240, 370])
  const frames = Array.from({ length: 1000 }, (_, i) => [i * 0.05])
  const data = { signals: { frames }, report: { duration: 50 } }
  const risk = { scores: new Int16Array(1000).fill(18) }
  const behaviour = { readings: [] }
  const draft = restoreReel(initial, null, data, risk, behaviour)
  assert.deepEqual(draft.chosen, [true, true, true, false])
  draft.chosen = [false, false, true, true]
  draft.vertical = true
  draft.separate = true
  const c = retime(draft.clips[0], 'start', 10.7, data, risk, behaviour)
  draft.clips[0] = retime(c, 'end', 46.9, data, risk, behaviour)
  const saved = JSON.parse(JSON.stringify(reelEdits(initial, draft, 4)))
  assert.equal(saved.windowSeconds, 4)
  assert.deepEqual(saved.clips[0], { peak: 40, selected: false, cut: { lead: 879, frames: 1086 } })
  risk.scores[800] = 93
  const changed = [initial[3], initial[0], ...plan([450])]
  const restored = restoreReel(changed, saved, data, risk, behaviour)
  assert.deepEqual(restored.chosen, [true, false, true])
  assert.ok(restored.vertical && restored.separate)
  assert.equal(restored.clips[0], changed[0])
  assert.equal(restored.clips[1].start, c.start)
  assert.equal(restored.clips[1].scores.length, 1086)
  assert.equal(restored.clips[1].scores[879], 93)
  restored.clips[1] = changed[1]
  assert.equal(reelEdits(changed, restored, 4).clips[1].cut, null)
})

test('new suggestions stay out of a reel that turned them all down', () => {
  const frames = Array.from({ length: 1000 }, (_, i) => [i * 0.05])
  const data = { signals: { frames }, report: { duration: 50 } }
  const risk = { scores: new Int16Array(1000).fill(18) }
  const restore = (clips) =>
    restoreReel(plan([450, 800, 100]), { clips, custom: [] }, data, risk, { readings: [] }).chosen
  assert.deepEqual(restore([]), [true, true, true])
  const off = [40, 12, 18.5].map((peak) => ({ peak, selected: false, cut: null }))
  assert.deepEqual(restore(off), [false, false, false])
  assert.deepEqual(restore([...off.slice(0, 2), { ...off[2], selected: true }]), [true, false, true])
})

test('custom ranges validate on the output frame grid and fit at the end of the video', () => {
  assert.deepEqual(customRange(3.19, 4.19, 4.19), { startFrame: 95, frames: 30 })
  assert.deepEqual(customRange(0, 60, 61), { startFrame: 0, frames: 1800 })
  assert.deepEqual(customRange(2.5, 4.18, 4.18), { startFrame: 75, frames: 50 })
  for (const pair of [
    [-1, 4],
    [0, 0.9],
    [23, 20],
    [0, 61],
    [89, 91],
    [NaN, 5],
  ])
    assert.throws(() => customRange(...pair, 90))
})

test('manual clips survive without suggestions, even across unscored footage', () => {
  const data = { report: { duration: 20 }, signals: { frames: [[0], [2], [3], [4], [8]] } }
  const risk = { scores: [-1, 20, 80, 11, -1] }
  const behaviour = { readings: [] }
  const item = { id: 'first', title: 'Starting out', startFrame: 0, frames: 180, selected: true }
  const clip = customHighlight(item, data, risk, behaviour)
  assert.equal(clip.peak, 3)
  assert.equal(clip.scores[0], -1)
  const cut = retime(clip, 'start', 4, data, risk, behaviour)
  assert.equal(cut.peak, 4)
  assert.equal(cut.start, 4)
  assert.equal(cut.customId, item.id)
  const other = { ...item, id: 'second', selected: false }
  const draft = restoreReel(
    [],
    { clips: [], custom: [item, other], vertical: true, separate: false },
    data,
    risk,
    behaviour,
  )
  assert.deepEqual(draft.chosen, [true, false])
  const saved = reelEdits([], draft, 2)
  assert.deepEqual(saved.custom, [item, other])
  assert.deepEqual(saved.clips, [])
  const changed = restoreReel([], saved, data, { scores: [-1, -1, -1, -1, -1] }, behaviour)
  assert.equal(changed.clips[0].peak, 0)
  assert.ok(changed.clips[0].scores.every((s) => s === -1))
})

test('custom clips and auto edits are independent at the same timestamp', () => {
  const initial = plan([100])
  const data = { report: { duration: 20 }, signals: { frames: [[0], [5]] } }
  const risk = { scores: [0, 80] },
    behaviour = { readings: [] }
  const item = { id: 'extra', title: 'Context', startFrame: 90, frames: 210, selected: true }
  const settings = {
    clips: [{ peak: 5, cut: { lead: 45, frames: 90 }, selected: false }],
    custom: [item],
    vertical: false,
    separate: true,
    windowSeconds: 2,
  }
  const draft = restoreReel(initial, settings, data, risk, behaviour)
  assert.deepEqual(
    draft.clips.map((c) => c.peak),
    [5, 5],
  )
  assert.deepEqual(draft.chosen, [true, false])
  assert.deepEqual(reelEdits(initial, draft, 2), settings)
})

test('reordering keeps selections and edited timings attached, including a shared peak', () => {
  const initial = plan([100, 240, 370])
  const data = { report: { duration: 50 }, signals: { frames: [[0], [5]] } }
  const risk = { scores: [0, 80] },
    behaviour = { readings: [] }
  const item = { id: '5', title: 'Context', startFrame: 90, frames: 210, selected: true }
  const settings = {
    clips: [{ peak: 5, cut: { lead: 45, frames: 90 }, selected: false }],
    custom: [item],
    vertical: false,
    separate: true,
    windowSeconds: 2,
  }
  const original = restoreReel(initial, settings, data, risk, behaviour)
  assert.equal(moveHighlight(original, 1, 1), original)
  const draft = moveHighlight(original, 0, 2)
  assert.deepEqual(original.clips.map(clipKey), ['5', 5, 12, 18.5])
  assert.deepEqual(draft.clips.map(clipKey), [5, 12, '5', 18.5])
  assert.deepEqual(draft.chosen, [false, true, true, true])
  const saved = JSON.parse(JSON.stringify(reelEdits(initial, draft, 2)))
  assert.deepEqual(saved.order, [5, 12, '5', 18.5])
  const restored = restoreReel(initial.toReversed(), saved, data, risk, behaviour)
  assert.deepEqual(restored.clips.map(clipKey), saved.order)
  assert.equal(restored.clips[0].scores.length, 90)
  assert.deepEqual(restored.clips.filter((_, i) => restored.chosen[i]).map(clipKey), [12, '5', 18.5])
  const back = moveHighlight(restored, 2, 0)
  assert.deepEqual(back.clips.map(clipKey), original.clips.map(clipKey))
  assert.deepEqual(back.chosen, original.chosen)
})

test('hidden peaks retain their place through moves, new clips and deletion', () => {
  const initial = plan([100, 240, 370])
  const data = { report: { duration: 50 }, signals: { frames: [[0]] } }
  const risk = { scores: [0] },
    behaviour = { readings: [] }
  const settings = {
    clips: [],
    custom: [],
    order: [18.5, 12, 5],
    vertical: false,
    separate: false,
    windowSeconds: 2,
  }
  const visible = [initial[0], initial[2]]
  const focused = restoreReel(visible, settings, data, risk, behaviour)
  const moved = moveHighlight(focused, 1, 0)
  assert.deepEqual(reelEdits(visible, moved, 2).order, [5, 12, 18.5])
  const extra = { ...initial[1], customId: 'new' }
  const added = { ...moved, clips: [extra, ...moved.clips], chosen: [true, ...moved.chosen] }
  const saved = reelEdits(visible, added, 2)
  const full = restoreReel(initial, saved, data, risk, behaviour)
  assert.deepEqual(full.clips.map(clipKey), ['new', 12, 5, 18.5])
  const removed = { ...full, clips: full.clips.slice(1), chosen: full.chosen.slice(1) }
  assert.deepEqual(reelEdits(initial, removed, 2).order, [12, 5, 18.5])
})
