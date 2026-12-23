import assert from 'node:assert/strict'
import test from 'node:test'
import { gazeDensity, groupCounts } from '../src/chartData.ts'

test('counts by group, leaving out groups with nothing', () => {
  const counts = groupCounts([{ group: 'Eyes' }, { group: 'Voice' }, { group: 'Eyes' }])
  assert.deepEqual(
    [...counts],
    [
      ['Eyes', 2],
      ['Voice', 1],
    ],
  )
})

test('the density map ignores gaps and other faces and preserves the axis signs', () => {
  const eyes = [
    { x: -7.4, y: 4 },
    null,
    { x: 7, y: -4 },
    { x: -7, y: 3.9 },
    { x: 1, y: -2 },
    { x: 50, y: 30 },
  ]
  const density = gazeDensity(eyes, new Int32Array([1, 1, 0, 2, 2, 2]))
  assert.equal(density.length, 3)
  assert.deepEqual(density[0], { x: -7, y: 4, intensity: 1 })
  assert.ok(density[1].intensity < 1 && density[1].y === -2)
  assert.equal(density[2].x, 50)
  assert.deepEqual(gazeDensity(eyes, new Int32Array(6)), [])
})
