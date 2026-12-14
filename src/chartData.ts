import type { EyeTrack } from './eyes'
import type { Tell, TellGroup } from './tells'

export function groupCounts(tells: Tell[]) {
  const groups = new Map<TellGroup, number>()
  for (const tell of tells) groups.set(tell.group, (groups.get(tell.group) ?? 0) + 1)
  return groups
}

export function activityBins(tells: Tell[], duration: number) {
  const step =
    [1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find((t) => duration <= t * 60) ?? Math.ceil(duration / 60)
  const count = Math.max(1, Math.ceil(duration / step))
  const bins = Array.from({ length: count }, (_, i) => ({
    start: i * step,
    end: Math.min((i + 1) * step, duration),
    items: [] as Tell[],
  }))
  for (const tell of tells) {
    if (tell.at < 0 || tell.at > duration) continue
    bins[Math.min(count - 1, Math.floor(tell.at / step))].items.push(tell)
  }
  return {
    step,
    bins: bins.map((b) => ({ ...b, counts: groupCounts(b.items) })),
    peak: Math.max(1, ...bins.map((b) => b.items.length)),
  }
}

// Accumulate positions at one percentage point of eye width per cell.
// Keep this independent of the moving playhead and the video frame rate.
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
