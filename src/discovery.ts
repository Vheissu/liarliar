import { passage, type Passage } from './contradictions.ts'
import type { Report } from './model'
import { fps, type CustomClip } from './reel.ts'

export interface ViralMoment {
  passage: Passage
  hook: string
  reason: string
  category: string
  score: number
  scores: { opening: number; clarity: number; surprise: number; payoff: number }
}
export interface QuestionDodge {
  question: Passage
  reply: Passage
  category: string
  hook: string
  missing: string
  context: string
}
export type Discovery = { moments: ViralMoment[]; dodges: QuestionDodge[] }
export type Finding = ViralMoment | QuestionDodge

// Keep one continuous stretch of footage, including the pause before an answer.
// Both halves share a frame boundary so the cut never repeats or drops a frame.
export function discoveryClips(
  report: Pick<Report, 'transcript' | 'duration'>,
  item: Finding,
): CustomClip[] {
  const question = 'question' in item
  const first = question ? item.question : item.passage
  const last = question ? item.reply : item.passage
  const from = passage(report.transcript, first).start
  const to = passage(report.transcript, last).end
  const limit = Math.floor(report.duration * fps + 1e-6)
  const start = Math.max(0, Math.floor(from * fps))
  const end = Math.min(limit, Math.ceil(to * fps))
  const title = item.hook.trim().slice(0, 80)
  if (end - start < (question ? 2 : 1) * fps || end - start > 60 * fps) return []
  if (!question)
    return [
      {
        id: 'moment-' + first.first + '-' + first.last + '-0',
        title,
        part: 'Moment',
        startFrame: start,
        frames: end - start,
        selected: true,
      },
    ]
  const id = 'qa-' + first.first + '-' + first.last + '-' + last.last
  const boundary = Math.max(
    start + fps,
    Math.min(end - fps, Math.round(report.transcript[last.first].start * fps)),
  )
  return [
    { id: id + '-0', title, part: 'Question', startFrame: start, frames: boundary - start, selected: true },
    { id: id + '-1', title, part: 'Reply', startFrame: boundary, frames: end - boundary, selected: true },
  ]
}
