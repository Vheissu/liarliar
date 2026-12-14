import assert from 'node:assert/strict'
import test from 'node:test'
import { activityBins, gazeDensity, groupCounts } from '../src/chartData.ts'

test('a tell only belongs to one interval, including the exact end of the video', () => {
  const events = [
    { at: 0, group: 'Eyes' },
    { at: 1, group: 'Voice' },
    { at: 1.7, group: 'Eyes' },
    { at: 4.25, group: 'Eyes' },
  ]
  const { bins, step, peak } = activityBins(events, 4.25)
  assert.equal(step, 1)
  assert.equal(peak, 2)
  assert.deepEqual(
    bins.map((b) => b.items.length),
    [1, 2, 0, 0, 1],
  )
  assert.equal(bins[4].end, 4.25)
  assert.equal(groupCounts(events).get('Eyes'), 3)
  assert.deepEqual([...bins[1].counts.values()], [1, 1])
  assert.equal(activityBins([], 0).bins.length, 1)
  assert.equal(activityBins([], 2789).step, 60)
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
