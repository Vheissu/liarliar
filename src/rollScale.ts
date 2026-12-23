import { atTime } from './frames.ts'
import type { Frame } from './model'

// Geometry for the chart roll. Every lane shares one time axis.

const steps = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600]

// The smallest round interval that leaves room for each label.
export function tickStep(duration: number, width: number, room = 78) {
  const second = width / Math.max(duration, 0.001)
  return steps.find((s) => s * second >= room) ?? steps[steps.length - 1]
}

export function ticks(duration: number, step: number) {
  const marks: number[] = []
  // Leave out a label that would hang over the end of the paper.
  for (let t = 0; t <= duration - step * 0.35 || !marks.length; t += step) marks.push(t)
  return marks
}

// Show about ten seconds at the closest zoom, and never less than the whole
// recording at the widest.
export const maxZoom = (duration: number) => Math.max(1, duration / 10)

export function clampZoom(zoom: number, duration: number) {
  return Math.min(maxZoom(duration), Math.max(1, zoom))
}

// Keep the moment under the pointer still while the paper stretches.
export function zoomAround(from: number, to: number, scroll: number, x: number, width: number) {
  const at = (scroll + x) / (width * from)
  return Math.max(0, Math.min(width * to - width, at * width * to - x))
}

// The strongest frame in each pixel column, so a spike shorter than a pixel
// still shows. Untracked columns hold -1.
export function peaks(
  scores: ArrayLike<number>,
  frames: Frame[],
  start: number,
  length: number,
  columns: number,
) {
  const result = new Int32Array(columns).fill(-1)
  if (!frames.length || length <= 0) return result
  const second = columns / length
  let i = atTime(frames, start)
  for (let x = 0; x < columns; x++) {
    const end = start + (x + 1) / second
    // Between two frames a zoomed column keeps showing the last one.
    let best = frames[i][0] <= end ? i : -1
    while (i + 1 < frames.length && frames[i + 1][0] < end) {
      i++
      if (best < 0 || scores[i] > scores[best]) best = i
    }
    if (best >= 0 && scores[best] >= 0) result[x] = best
  }
  return result
}

// Averaged over several seconds, speech looks like one flat band. Measure the
// quietest and loudest stretches at this zoom, so the bars can use the space
// between them. An even recording keeps its even look.
export function loudness(wave: number[], step: number): [number, number] {
  if (step <= 1 || wave.length < step * 4) return [0, 100]
  const levels: number[] = []
  for (let at = 0; at + step <= wave.length; at += step) {
    const a = Math.floor(at),
      b = Math.floor(at + step)
    let sum = 0
    for (let i = a; i < b; i++) sum += wave[i]
    levels.push(sum / (b - a))
  }
  levels.sort((x, y) => x - y)
  const high = levels[Math.floor(levels.length * 0.98)]
  const low = levels[Math.floor(levels.length * 0.04)]
  return [Math.max(0, Math.min(low, high * 0.6)), Math.max(high, 1)]
}

// Number a flag only when its neighbours leave space for the digits.
export function roomyFlags(times: number[], pixelsPerSecond: number, room = 22) {
  const roomy = new Set<number>()
  let last = -Infinity
  times.forEach((t, i) => {
    const x = t * pixelsPerSecond
    if (x - last < room) return
    roomy.add(i)
    last = x
  })
  return roomy
}
