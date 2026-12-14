import test from 'node:test'
import assert from 'node:assert/strict'
import { findTells } from '../src/tells.ts'
import { analyseBehaviour, focusMask } from '../src/behaviour.ts'

function scan(edit, word = null, fps = 30, focus = null, transcript = []) {
  const frames = Array.from({ length: fps * 10 }, (_, i) => {
    const t = i / fps
    const row = [t, 110, 0, 0, 3, 0, 0, 0, -52, -52, 80, 0, 0, 0, 0]
    edit(row, t)
    return row
  })
  const { runs } = analyseBehaviour(frames, [], focusMask(frames.length, focus))
  return findTells(frames, runs, word ? [{ word, start: 3.9, end: 4.1, segment: 3 }] : [], transcript)
}
function gesture(row, t, col) {
  if (Math.abs(t - 4) < 0.32) {
    row[col] = 13 * (1 - Math.abs(t - 4) / 0.32)
    row[14] = Math.max(0, 0.15 * (1 - Math.abs(t - 4) / 0.15))
  }
}

test('spoken yes/no and gestures are scored in both directions', () => {
  for (const fps of [24, 30, 60]) {
    for (const [word, col, group] of [
      ['yes', 3, 'Mismatch'],
      ['yeah', 11, 'In sync'],
      ['no', 11, 'Mismatch'],
      ['nope', 3, 'In sync'],
    ]) {
      const events = scan((r, t) => gesture(r, t, col), word, fps)
      assert.equal(events.length, 1)
      assert.equal(events[0].group, group)
      assert.equal(events[0].at, 3.9)
      assert.equal(events[0].word, word)
    }
  }
})

test('turns, static jaws, cuts, ambiguous axes and off-time movements do not imply disagreement', () => {
  for (const edit of [
    (r, t) => {
      gesture(r, t, 3)
      if (t >= 4) r[3] = 13
    },
    (r, t) => {
      gesture(r, t, 3)
      r[14] = 0.005
    },
    (r, t) => {
      gesture(r, t, 3)
      if (t === 4) r[5] = 1
    },
    (r, t) => {
      gesture(r, t, 3)
      r[11] = (r[3] * 2) / 3
    },
    (r, t) => gesture(r, t + 1, 3),
  ])
    assert.deepEqual(
      scan(edit, 'yes').filter((e) => e.word),
      [],
    )
  assert.deepEqual(
    scan((r, t) => gesture(r, t, 3), 'yes', 30, {
      ranges: [
        [0, 80],
        [150, 300],
      ],
    }),
    [],
  )
})

test('a pause and pair of blinks require complete close-open cycles on the same face', () => {
  const edit = (r, t) => {
    if ([1, 6, 7].some((at) => t >= at && t < at + 0.12)) r[12] = 0.6
  }
  assert.ok(scan(edit).some((e) => e.kind === 'rebound'))
  for (const split of [(r) => (r[5] = 1), (r) => (r[3] = null), (r) => (r[12] = null)]) {
    assert.ok(
      !scan((r, t) => {
        edit(r, t)
        if (t === 4) split(r)
      }).some((e) => e.kind === 'rebound'),
    )
  }
  assert.ok(
    scan((r, t) => {
      if ([1, 1.5, 2].some((at) => t >= at && t < at + 0.1)) r[12] = 0.8
    }).some((e) => e.kind === 'burst'),
  )
})

test('wrist stillness needs continued visibility, and a hand approach needs a prior distance', () => {
  assert.ok(
    scan((r, t) => {
      if (t < 3) r[6] = 80
    }).some((e) => e.kind === 'quiet'),
  )
  assert.ok(!scan((r, t) => (r[6] = t < 3 ? 80 : null)).some((e) => e.kind === 'quiet'))
  assert.ok(
    scan((r, t) => {
      if (t >= 2 && t < 3) r[10] = 24
    }).some((e) => e.kind === 'touch'),
  )
  assert.ok(!scan((r) => (r[10] = 24)).some((e) => e.kind === 'touch'))
})

test('shoulder lift and return is distinct from a symmetric camera movement', () => {
  assert.ok(
    scan((r, t) => {
      if (t >= 2 && t < 2.6) r[8] = -40
    }).some((e) => e.kind === 'shrug'),
  )
  assert.ok(
    !scan((r, t) => {
      if (t >= 2 && t < 2.6) r[8] = r[9] = -40
    }).some((e) => e.kind === 'shrug'),
  )
})
test('separate gaze breaks from head turns, and lip presses from an open jaw', () => {
  assert.ok(
    scan((r, t) => {
      if (t >= 2 && t < 2.5) r[2] = 13
    }).some((e) => e.kind === 'gaze'),
  )
  assert.ok(
    !scan((r, t) => {
      if (t >= 2 && t < 2.5) r[2] = r[3] = 13
    }).some((e) => e.kind === 'gaze'),
  )
  assert.ok(
    scan((r, t) => {
      if (t >= 2 && t < 2.5) r[13] = 0.5
    }).some((e) => e.kind === 'lips'),
  )
  assert.ok(
    !scan((r, t) => {
      if (t >= 2 && t < 2.5) r[13] = r[14] = 0.5
    }).some((e) => e.kind === 'lips'),
  )
})
test('voice and posture movements use their own prior levels', () => {
  assert.ok(
    scan((r, t) => {
      if (t > 3) r[1] = 167
    }).some((e) => e.kind === 'pitch'),
  )
  assert.ok(
    scan((r, t) => {
      if (t < 3) {
        r[3] = Math.sin(t * 4) * 12
        r[4] = 24
      }
    }).some((e) => e.kind === 'freeze'),
  )
  assert.ok(
    scan((r, t) => {
      r[6] = t % 0.6 < 0.12 ? 100 : 5
    }).some((e) => e.kind === 'rhythm'),
  )
  const text = [
    { start: 0, end: 2, text: 'Ready?' },
    { start: 4, end: 6, text: 'Yes.' },
  ]
  assert.ok(scan(() => {}, null, 30, null, text).some((e) => e.kind === 'delay'))
})

test('a noun after no and a mixed answer do not produce false word conflicts', () => {
  const rows = Array.from({ length: 240 }, (_, i) => {
    const row = [i / 30, 100, 0, 0, 2, 0, 0, 0, -50, -50, 60, 0, 0, 0, 0]
    gesture(row, i / 30, 11)
    return row
  })
  const run = new Int32Array(rows.length).fill(1)
  const words = [{ word: 'no', start: 3.9, end: 4.1, segment: 3 }]
  for (const text of ['They had no creativity.', 'Yeah, no, I think so.', 'Yes or no?']) {
    assert.equal(findTells(rows, run, words, [{ start: 3, end: 5, text }]).filter((t) => t.word).length, 0)
  }
  const turns = [
    { start: 3, end: 4, speaker: 'A' },
    { start: 4, end: 5, speaker: 'B' },
  ]
  const [tell] = findTells(rows, run, words, [{ start: 3, end: 5, text: 'No, I disagree.' }], turns)
  assert.equal(tell.group, 'Mismatch')
  assert.equal(tell.voiceChange, true)
})

test('switching to a higher voice cannot manufacture a pitch rise', () => {
  const frames = Array.from({ length: 300 }, (_, i) => [i / 30, i < 90 ? 105 : 158, 0, 0, 1, 0])
  const runs = new Int32Array(300).fill(1)
  const turns = [
    { start: 0, end: 3, speaker: 'A' },
    { start: 3, end: 10, speaker: 'B' },
  ]
  assert.ok(!findTells(frames, runs, [], [], turns).some((t) => t.kind === 'pitch'))
})
