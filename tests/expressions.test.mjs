import { test } from 'node:test'
import assert from 'node:assert/strict'
import { filterTells, parentGroup, findTells } from '../src/tells.ts'

const points = [33, 263, 133, 362, 105, 107, 334, 336, 1, 61, 291]
function scan(edit, fps = 30) {
  const frames = [],
    xy = [],
    runs = new Int32Array(4 * fps).fill(1)
  for (let i = 0; i < runs.length; i++) {
    const t = i / fps
    const p = { brow: 0, gap: 0, smile: 0, roll: 0, zoom: 1, dy: 0 }
    const f = [t, 110, 0, 0, 0, 0, null, null, -55, -55, 80, 0, 0, 0, 0.01]
    edit(t, p, f)
    if (p.split) runs[i] = 0
    frames.push(f)
    const v = (p.roll * Math.PI) / 180
    for (const [x, y] of [
      [-50, 0],
      [50, 0],
      [-18, 0],
      [18, 0],
      [-34, -23 - p.brow],
      [-16 + p.gap, -23 - p.brow],
      [34, -23 - p.brow],
      [16 - p.gap, -23 - p.brow],
      [0, 30],
      [-31 - p.smile, 65 - p.smile],
      [31 + p.smile, 65 - p.smile],
    ]) {
      xy.push(
        p.missing ? 0 : 5000 + 10 * p.zoom * (x * Math.cos(v) - y * Math.sin(v)),
        5000 + 10 * (p.dy + p.zoom * (x * Math.sin(v) + y * Math.cos(v))),
      )
    }
  }
  const geometry = {
    signals: { frames, points },
    landmarks: new Uint16Array(xy),
    report: { width: 1000, height: 1000 },
  }
  return findTells(frames, runs, [], [], [], undefined, geometry)
}
const during = (t) => t >= 1 && t < 1.35
test('independent brow, lip, head and shoulder movements survive different frame rates', () => {
  for (const fps of [24, 30, 60])
    for (const [kind, changes] of Object.entries({
      brow: { brow: 6 },
      furrow: { brow: -4, gap: 1.6 },
      smile: { smile: 7 },
      tilt: { roll: -11 },
      both: { shoulder: true },
    })) {
      const events = scan((t, p, f) => {
        if (!during(t)) return
        Object.assign(p, changes)
        if (p.shoulder) {
          f[4] = 17
          f[8] = f[9] = -47
        }
      }, fps)
      assert.deepEqual(
        events.map((t) => t.kind),
        [kind],
      )
      assert.ok(events[0].at >= 1 && events[0].end > 1.35)
    }
})
test('a later tilt adds context to a furrow only in the same shot', () => {
  const edit = (t, p) => {
    if (during(t)) {
      p.brow = -5
      p.gap = 1
    }
    if (t >= 1.7 && t < 2.1) p.roll = 11
  }
  assert.match(scan(edit)[0].title, /then head tilts/)
  assert.doesNotMatch(
    scan((t, p) => {
      edit(t, p)
      if (t === 1.6) p.split = true
    })[0].title,
    /tilt/,
  )
})
test('exclude blinks, jaw openings, dips, camera changes, cuts and tracking gaps', () => {
  for (const edit of [
    (p, f) => {
      p.brow = 7
      f[12] = 0.65
    },
    (p, f) => {
      p.smile = 8
      f[14] = 0.25
    },
    (p, f) => {
      f[8] = f[9] = -45
      f[4] = 15
      p.dy = 20
    },
    (p) => {
      p.zoom = 1.3
      p.dy = 13
    },
    (p, f) => {
      p.brow = 7
      f[11] = 13
    },
    (p) => {
      p.brow = 8
      p.split = true
    },
    (p) => {
      p.brow = 8
      p.missing = true
    },
  ])
    assert.deepEqual(
      scan((t, p, f) => {
        if (during(t)) edit(p, f)
      }),
      [],
    )
  assert.deepEqual(
    scan((t, p) => {
      if (t >= 1) p.brow = 8
    }),
    [],
  )
})

test('brow, mouth and posture filters keep their chart group', () => {
  const events = ['brow', 'furrow', 'smile', 'lips', 'tilt', 'shrug', 'both', 'gaze'].map((kind) => ({
    kind,
  }))
  for (const [filter, group, kinds] of [
    ['Brows', 'Face', ['brow', 'furrow']],
    ['Mouth', 'Face', ['smile', 'lips']],
    ['Shoulders', 'Body', ['shrug', 'both']],
    ['Head tilt', 'Body', ['tilt']],
    ['Gaze shifts', 'Eyes', ['gaze']],
  ]) {
    assert.equal(parentGroup(filter), group)
    assert.deepEqual(
      filterTells(events, filter).map((e) => e.kind),
      kinds,
    )
  }
})
