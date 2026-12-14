import test from 'node:test'
import assert from 'node:assert/strict'
import { findTells, filterTells } from '../src/tells.ts'

function scan(edit, { fps = 30, turns = [] } = {}) {
  const frames = [],
    eyes = [],
    runs = new Int32Array(8 * fps)
  for (let i = 0; i < runs.length; i++) {
    const t = i / fps
    const f = [t, 112, 0, 0, 1, 0, null, null, null, null, null, 0, 0, 0, 0]
    const e = { x: 0, y: 0, dx: -14, dy: 2 }
    const result = edit(e, t, f)
    runs[i] = result === 'split' ? 2 : 1
    frames.push(f)
    eyes.push(result === 'missing' ? null : e)
  }
  return findTells(frames, runs, [], [], turns, eyes)
}
test('both axes use changes from the last resting position at different frame rates', () => {
  for (const fps of [24, 30, 60])
    for (const [axis, target, direction] of [
      ['x', 12, 'right'],
      ['x', -12, 'left'],
      ['y', 6, 'down'],
      ['y', -6, 'up'],
    ]) {
      const [tell] = scan(
        (e, t) => {
          e[axis] = -4 + (t >= 2 && t < 2.65 ? target : 0)
        },
        { fps },
      )
      assert.equal(tell.kind, 'gaze')
      assert.equal(tell.gaze.direction, direction)
      assert.equal(tell.gaze.returned, true)
      assert.equal(tell.gaze[axis], target)
      assert.ok(tell.at >= 2 && tell.at < 2.35 && tell.end >= 2.65)
    }
})
test('a sustained look need not return before the shot ends', () => {
  const events = scan((e, t) => {
    if (t >= 6) e.x = 13
  })
  const [tell] = filterTells(events, 'Gaze shifts')
  assert.equal(tell.kind, 'away')
  assert.equal(tell.gaze.returned, false)
  assert.equal(filterTells(events, 'Eyes').length, 1)
  assert.equal(filterTells(events, 'Blinks').length, 0)
  const longer = scan((e, t) => {
    if (t >= 2 && t < 4) e.y = -8
  })
  assert.equal(longer[0].kind, 'away')
  assert.equal(longer[0].gaze.returned, true)
})
test('a turn, wink, blink, tracking gap or cut cannot create a glance and return', () => {
  for (const change of [
    (e, f) => (f[3] = 14),
    (e, f) => (f[11] = 12),
    (e, f) => (f[12] = 0.7),
    (e) => (e.dx += 24),
    () => 'missing',
    () => 'split',
  ]) {
    const result = scan((e, t, f) => {
      if (t >= 2 && t < 2.6) e.x = 12
      if (t >= 2 && t < 2.6) return change(e, f)
    })
    assert.deepEqual(
      result.filter((t) => t.gaze),
      [],
    )
  }
  for (const gap of ['missing', 'split']) {
    assert.deepEqual(
      scan((e, t) => {
        if (t >= 2 && t < 2.65) e.x = 13
        if (t === 2.4) return gap
      }).filter((t) => t.gaze),
      [],
    )
  }
})
test('steady gaze needs prior movement and three continuously visible seconds', () => {
  const moving = (e, t) => {
    if (t < 2) e.x = 12 * Math.sin(7 * t)
  }
  assert.equal(filterTells(scan(moving), 'Steady gaze').length, 1)
  assert.deepEqual(
    scan(() => {}),
    [],
  )
  assert.deepEqual(
    filterTells(
      scan((e, t) => {
        moving(e, t)
        if (t === 4) return 'missing'
      }),
      'Steady gaze',
    ),
    [],
  )
})
test('a long closure requires both a strong lid reading and loss of the open-eye signal', () => {
  function close(e, t, f) {
    if (t >= 3 && t < 3.7) {
      f[12] = 0.72
      f[2] = null
      return 'missing'
    }
  }
  assert.equal(filterTells(scan(close), 'Blinks')[0].kind, 'closure')
  for (const fail of [(f) => (f[2] = 1), (f) => (f[12] = 0.46), () => 'split']) {
    assert.deepEqual(
      scan((e, t, f) => {
        if (close(e, t, f) && t >= 3.1) return fail(f)
      }),
      [],
    )
  }
})
test('a mid-speech pause needs the same speaker, a pitch gap and movement on either side', () => {
  const turns = [
    { start: 1, end: 3, speaker: 'A' },
    { start: 4.3, end: 6, speaker: 'A' },
  ]
  function edit(e, t, f) {
    if (t >= 3 && t < 4.3) f[1] = null
    f[14] = Math.abs(Math.sin(14 * t)) * 0.2
  }
  assert.equal(scan(edit, { turns })[0].kind, 'pause')
  const overlap = { start: 3.2, end: 3.8, speaker: 'B' }
  for (const segments of [[], [...turns, overlap], [turns[0], { ...turns[1], speaker: 'B' }]])
    assert.deepEqual(scan(edit, { turns: segments }), [])
  for (const change of [(f) => (f[1] = 120), (f) => (f[14] = 0)])
    assert.deepEqual(
      scan(
        (e, t, f) => {
          edit(e, t, f)
          change(f)
        },
        { turns },
      ),
      [],
    )
})

test('both eyes have to support the secondary direction of a diagonal glance', () => {
  for (const [dy, direction] of [
    [0, 'down and right'],
    [8, 'right'],
  ]) {
    const [tell] = scan((e, t) => {
      if (t >= 2 && t < 2.5) {
        e.x = 12
        e.y = 4
        e.dy += dy
      }
    })
    assert.equal(tell.gaze.direction, direction)
  }
})
