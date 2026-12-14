import test from 'node:test'
import assert from 'node:assert/strict'
import { trackEyes } from '../src/eyes.ts'

function project({
  angle = 0,
  width = 1280,
  height = 720,
  gap = 14,
  span = 60,
  missing,
  blink = 0,
  yaw = 0,
} = {}) {
  const points = [33, 133, 468, 160, 158, 144, 153, 362, 263, 473, 385, 387, 380, 373]
  const values = []
  function add(x, y) {
    const u = x * Math.cos(angle) - y * Math.sin(angle)
    const v = x * Math.sin(angle) + y * Math.cos(angle)
    values.push(Math.round(10000 * (0.5 + u / width)), Math.round(10000 * (0.5 + v / height)))
  }
  for (const offset of [-100, 40]) {
    add(offset, 0)
    add(offset + span, 0)
    add(offset + span * (offset < 0 ? 0.55 : 0.65), span * 0.05)
    for (const y of [-gap / 2, gap / 2]) for (const x of [0.35, 0.65]) add(offset + x * span, y)
  }
  if (missing) values[points.indexOf(missing) * 2] = 0
  const frames = [[0, 100, 10, yaw, 2, 0, null, null, null, null, null, 0, blink]]
  return trackEyes({
    landmarks: new Uint16Array(values),
    signals: { frames, points },
    report: { width, height },
  })[0]
}

test('iris axes follow the eye corners through roll, scale and portrait video', () => {
  for (const angle of [-0.65, 0, 0.45]) {
    for (const [width, height] of [
      [1280, 720],
      [720, 1280],
      [512, 512],
    ]) {
      const { x, y, dx, dy } = project({ angle, width, height })
      assert.ok(Math.abs(x - 10) < 0.25 && Math.abs(y - 5) < 0.25)
      assert.ok(Math.abs(dx + 10) < 0.4 && Math.abs(dy) < 0.4)
    }
  }
})

test('both eyes must be open, visible and large enough to measure', () => {
  for (const invalid of [
    { missing: 468 },
    { missing: 380 },
    { gap: 4 },
    { span: 9 },
    { blink: 0.6 },
    { yaw: -55 },
  ])
    assert.equal(project(invalid), null)
  assert.deepEqual(
    trackEyes({
      report: { width: 100, height: 100 },
      signals: { frames: [[0, 0, 1, 2]], points: [] },
      landmarks: new Uint16Array(),
    }),
    [null],
  )
})
