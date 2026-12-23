import { atTime } from './frames.ts'
import type { Analysis, Segment } from './model'
import type { Behaviour, Focus } from './behaviour'
import type { Risk } from './risk'

export const fps = 30
export type CustomClip = {
  part?: 'Earlier' | 'Later' | 'Moment' | 'Question' | 'Reply' | null
  id: string
  title: string
  startFrame: number
  frames: number
  selected: boolean
}
export type Highlight = {
  part?: CustomClip['part']
  customId?: string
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
    clips.push(
      sampleClip(
        { start, peak, title: tells.map((t) => t.title).join(' · ') || 'Signal shifts' },
        count,
        frames,
        risk,
        behaviour,
      ),
    )
  }
  return clips
}

// Resample saved measurements on the same frame grid for both automatic and
// manual cuts. An out-of-focus frame has no score or movement count.
function sampleClip(
  clip: Pick<Highlight, 'start' | 'peak' | 'title'>,
  count: number,
  frames: Analysis['signals']['frames'],
  risk: Risk,
  behaviour: Behaviour,
): Highlight {
  const scores: number[] = [],
    shifts: number[] = []
  let j = atTime(frames, clip.start)
  for (let n = 0; n < count; n++) {
    const t = clip.start + n / fps
    while (j + 1 < frames.length && frames[j + 1][0] <= t + 0.00001) j++
    scores.push(risk.scores[j])
    shifts.push(risk.scores[j] < 0 ? -1 : (behaviour.readings[j]?.count ?? -1))
  }
  return { ...clip, scores, shifts }
}

export type Edge = 'start' | 'end'
export const clipEnd = (clip: Highlight) => clip.start + clip.scores.length / fps
const maxFrames = fps * 60

// Custom clips use the video frame grid, independent of suggested peaks.
export function customRange(start: number, end: number, duration: number) {
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start < 0 ||
    end > duration + 1e-6 ||
    end <= start
  )
    throw new Error('Choose a start and a later end within the video.')
  const last = Math.floor(duration * fps + 1e-6)
  // At a fractional video end, shift a one-second selection back by at most a frame.
  const startFrame =
    end - start >= 1 - 1e-6 ? Math.min(Math.round(start * fps), last - fps) : Math.round(start * fps)
  const frames = Math.min(last, Math.round(end * fps)) - startFrame
  if (frames < fps || frames > maxFrames) throw new Error('Choose a clip between 1 and 60 seconds.')
  return { startFrame, frames }
}

export function customHighlight(
  item: Omit<CustomClip, 'selected'>,
  data: Analysis,
  risk: Risk,
  behaviour: Behaviour,
): Highlight {
  const start = item.startFrame / fps
  const clip = sampleClip(
    { start, peak: start, title: item.title },
    item.frames,
    data.signals.frames,
    risk,
    behaviour,
  )
  const strongest = clip.scores.indexOf(Math.max(...clip.scores))
  return { ...clip, part: item.part, customId: item.id, peak: start + strongest / fps }
}

// Frame offsets are relative to the peak. End is exclusive, so leave at
// least one frame after offset zero, even for a peak at the end of a shot.
export function editBounds(clip: Highlight, duration: number, edge: Edge) {
  if (clip.customId) {
    const end = clipEnd(clip)
    return edge === 'start'
      ? { min: Math.max(0, end - 60), max: end - 1 }
      : { min: clip.start + 1, max: Math.min(Math.floor(duration * fps + 1e-6) / fps, clip.start + 60) }
  }
  const start = Math.round((clip.start - clip.peak) * fps)
  const end = start + clip.scores.length
  const [low, high] =
    edge === 'start'
      ? [Math.max(end - maxFrames, -Math.floor(clip.peak * fps + 1e-6)), Math.min(0, end - fps)]
      : [
          Math.max(1, start + fps),
          Math.min(start + maxFrames, Math.floor((duration - clip.peak) * fps + 1e-6)),
        ]
  return { min: Math.max(0, clip.peak + low / fps), max: Math.min(duration, clip.peak + high / fps) }
}

export function retime(
  clip: Highlight,
  edge: Edge,
  time: number,
  data: Analysis,
  risk: Risk,
  behaviour: Behaviour,
) {
  const {
    signals: { frames },
    report,
  } = data
  const { min, max } = editBounds(clip, report.duration, edge)
  const target = clamp(time, min, max)
  if (clip.customId) {
    const range = customRange(
      edge === 'start' ? target : clip.start,
      edge === 'end' ? target : clipEnd(clip),
      report.duration,
    )
    return customHighlight(
      { id: clip.customId, title: clip.title, part: clip.part, ...range },
      data,
      risk,
      behaviour,
    )
  }
  const lead = Math.round((clip.peak - (edge === 'start' ? target : clip.start)) * fps)
  const tail = Math.round(((edge === 'end' ? target : clipEnd(clip)) - clip.peak) * fps)
  const start = Math.max(0, clip.peak - lead / fps)
  return sampleClip({ ...clip, start }, lead + tail, frames, risk, behaviour)
}

export function adjacentLine(clip: Highlight, transcript: Segment[], edge: Edge) {
  // Skip sub-frame slivers from snapping the previous edit to the 30 fps grid.
  if (edge === 'start') {
    const line = transcript.findLast((s) => s.start < clip.start - 1 / fps)
    if (line)
      return { text: line.text, time: clip.peak - Math.ceil((clip.peak - line.start) * fps - 1e-6) / fps }
  } else {
    const line = transcript.find((s) => s.end > clipEnd(clip) + 1 / fps)
    if (line)
      return { text: line.text, time: clip.peak + Math.ceil((line.end - clip.peak) * fps - 1e-6) / fps }
  }
}

// Keep numeric peak timestamps distinct from custom IDs, even for clips
// covering the exact same moment.
type ClipKey = number | string
export const clipKey = (clip: Highlight): ClipKey => clip.customId ?? clip.peak

export type ReelDraft = {
  order?: ClipKey[]
  vertical: boolean
  separate: boolean
  clips: Highlight[]
  chosen: boolean[]
}

export type ReelEdits = {
  order?: ClipKey[]
  vertical: boolean
  separate: boolean
  windowSeconds: Risk['seconds']
  custom: CustomClip[]
  clips: { peak: number; selected: boolean; cut: { lead: number; frames: number } | null }[]
}

function arrange(draft: ReelDraft, indices: number[]): ReelDraft {
  return {
    ...draft,
    clips: indices.map((i) => draft.clips[i]),
    chosen: indices.map((i) => draft.chosen[i]),
  }
}

// Keep temporarily hidden suggestions in their slots. Custom clips are always
// visible, so an absent custom ID means that the user removed it.
function fullOrder(clips: Highlight[], previous: ClipKey[]) {
  const visible = clips.map(clipKey)
  const keys = new Set(visible)
  const order: ClipKey[] = []
  let next = 0
  for (const key of previous) {
    if (keys.has(key)) order.push(visible[next++])
    else if (typeof key === 'number') order.push(key)
  }
  return order.concat(visible.slice(next))
}

export function moveHighlight(draft: ReelDraft, from: number, to: number): ReelDraft {
  if (from === to || !draft.clips[from] || !draft.clips[to]) return draft
  const indices = draft.clips.map((_, i) => i)
  indices.splice(from, 1)
  indices.splice(to, 0, from)
  const moved = arrange(draft, indices)
  moved.order = fullOrder(moved.clips, draft.order ?? [])
  return moved
}

// Suggested cuts follow a peak. Custom clips keep absolute boundaries even
// when a different focus or scoring window changes the strongest moment.
export function reelEdits(
  initial: Highlight[],
  draft: ReelDraft,
  windowSeconds: Risk['seconds'],
): ReelEdits {
  const edits: ReelEdits = {
    vertical: draft.vertical,
    separate: draft.separate,
    windowSeconds,
    clips: [],
    custom: [],
  }
  if (draft.order) edits.order = fullOrder(draft.clips, draft.order)
  draft.clips.forEach((clip, i) => {
    const selected = draft.chosen[i]
    const frames = clip.scores.length
    if (clip.customId) {
      edits.custom.push({
        id: clip.customId,
        ...(clip.part ? { part: clip.part } : {}),
        title: clip.title,
        selected,
        startFrame: Math.round(clip.start * fps),
        frames,
      })
    } else {
      const lead = Math.round((clip.peak - clip.start) * fps)
      edits.clips.push({ peak: clip.peak, selected, cut: initial.includes(clip) ? null : { lead, frames } })
    }
  })
  return edits
}

export function restoreReel(
  initial: Highlight[],
  edits: ReelEdits | null,
  data: Analysis,
  risk: Risk,
  behaviour: Behaviour,
): ReelDraft {
  const custom = edits?.custom ?? []
  const saved = new Map(edits?.clips.map((edit) => [edit.peak, edit]))
  // Three start out ticked. Once someone unticks them all, new ones stay out too.
  const declined = saved.size >= 3 && [...saved.values()].every((edit) => !edit.selected)
  const draft: ReelDraft = {
    vertical: edits?.vertical ?? false,
    separate: edits?.separate ?? false,
    chosen: [
      ...custom.map((item) => item.selected),
      ...initial.map((clip, i) => saved.get(clip.peak)?.selected ?? (!declined && i < 3)),
    ],
    clips: [
      ...custom.map((item) => customHighlight(item, data, risk, behaviour)),
      ...initial.map((clip) => {
        const cut = saved.get(clip.peak)?.cut
        if (!cut) return clip
        const start = Math.max(0, clip.peak - cut.lead / fps)
        if (start + cut.frames / fps > data.report.duration + 1e-6) return clip
        if (Math.abs(clip.start - start) < 0.00001 && cut.frames === clip.scores.length) return clip
        return sampleClip({ ...clip, start }, cut.frames, data.signals.frames, risk, behaviour)
      }),
    ],
  }
  if (!edits?.order?.length) return draft
  draft.order = edits.order
  const rank = new Map(edits.order.map((key, i) => [key, i]))
  const position = (i: number) => rank.get(clipKey(draft.clips[i])) ?? rank.size
  // Stable sort leaves newly suggested clips in score order after saved ones.
  return arrange(
    draft,
    draft.clips.map((_, i) => i).sort((a, b) => position(a) - position(b)),
  )
}
