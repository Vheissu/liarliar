import type { EyeTrack } from './eyes'
import type { Tell, TellGroup } from './tells'

export function groupCounts(tells: Tell[]) {
  const groups = new Map<TellGroup, number>()
  for (const tell of tells) groups.set(tell.group, (groups.get(tell.group) ?? 0) + 1)
  return groups
}

// Accumulate positions at one percentage point of eye width per cell.
// Rebuild this map when focus changes, independently of the playhead.
export function gazeDensity(eyes: EyeTrack, runs: Int32Array) {
  const grid = new Map<number, number>()
  let peak = 0
  for (let i = 0; i < eyes.length; i++) {
    const e = eyes[i]
    if (!runs[i] || !e) continue
    const key = (Math.round(e.y) + 30) * 101 + Math.round(e.x) + 50
    const count = (grid.get(key) ?? 0) + 1
    grid.set(key, count)
    peak = Math.max(peak, count)
  }
  return Array.from(grid, ([key, count]) => ({
    x: (key % 101) - 50,
    y: Math.floor(key / 101) - 30,
    intensity: Math.log1p(count) / Math.log1p(peak),
  }))
}
