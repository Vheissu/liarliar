import type { Analysis, Segment } from './model'
import type { Behaviour, Focus } from './behaviour'
import type { Risk } from './risk'

export const fps = 30
export type Highlight = {
  start: number
  peak: number
  title: string
  scores: number[]
  shifts: number[]
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

// Prefer a sentence or a natural gap over a hard cut in the middle of a
// caption. Never extend beyond the selected person's appearance.
function boundaries(text: Segment[], low: number, high: number, from: number, to: number) {
  const candidates = text.filter((s) => s.end >= low && s.start <= high)
  const before = candidates.filter((s) => s.start <= from && s.start >= low)
  const after = candidates.filter((s) => s.end >= to && s.end <= high)
  const sentence = (s: Segment) => /[.!?]["’”']?$/.test(s.text.trim())
  const gap = candidates.findIndex(
    (s, i) =>
      i > 0 &&
      s.start - candidates[i - 1].end > 0.55 &&
      candidates[i - 1].end <= from + 0.25 &&
      s.start > from,
  )
  const opening = before
    .filter((s, i) => i > 0 && (sentence(before[i - 1]) || s.start - before[i - 1].end > 0.55))
    .at(-1)
  const closing = after.find((s, i) => sentence(s) || (after[i + 1] && after[i + 1].start - s.end > 0.55))
  return [
    gap > 0
      ? Math.max(low, candidates[gap - 1].end, from - 0.15)
      : (opening?.start ?? before.at(-1)?.start ?? Math.max(low, from - 1.1)),
    closing?.end ?? after[0]?.end ?? Math.min(high, to + 1.3),
  ]
}

export function highlights(
  { signals: { frames }, report }: Analysis,
  risk: Risk,
  behaviour: Behaviour,
  focus: Focus | null,
) {
  const clips: Highlight[] = []
  for (const index of risk.peaks) {
    if (clips.length === 5) break
    const peak = frames[index][0]
    const range = focus?.ranges.find(([a, b]) => a <= index && index < b)
    if (focus && !range) continue
    const low = Math.max(range ? frames[range[0]][0] : 0, peak - 6)
    const high = Math.min(range ? (frames[range[1]]?.[0] ?? report.duration) : report.duration, peak + 8)
    const tells = risk.drivers[index]?.tells ?? []
    const from = clamp(Math.min(peak - 0.65, ...tells.map((t) => t.start)), low, peak)
    const to = clamp(Math.max(peak + 0.85, ...tells.map((t) => t.end)), peak, high)
    const [a, b] = boundaries(report.transcript, low, high, from, to)
    // Align a rendered frame exactly with the peak, including VFR sources.
    const lead = Math.floor((peak - clamp(a, low, peak)) * fps + 1e-6)
    const start = Math.max(low, peak - lead / fps)
    const count = lead + Math.floor((clamp(b, peak, high) - peak) * fps + 1e-6)
    if (
      count <= lead ||
      count < fps ||
      clips.some((c) => c.start < start + count / fps && start < c.start + c.scores.length / fps)
    )
      continue
    const scores: number[] = [],
      shifts: number[] = []
    let j = index
    while (j > 0 && frames[j][0] > start) j--
    for (let n = 0; n < count; n++) {
      const t = start + n / fps
      while (j + 1 < frames.length && frames[j + 1][0] <= t + 0.00001) j++
      scores.push(risk.scores[j])
      shifts.push(behaviour.readings[j]?.count ?? -1)
    }
    clips.push({
      start,
      peak,
      title: tells.map((t) => t.title).join(' · ') || 'Signal shifts',
      scores,
      shifts,
    })
  }
  return clips
}
