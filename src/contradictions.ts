import type { Report, Segment } from './model'
import { fps, type CustomClip } from './reel.ts'

export type Passage = { first: number; last: number }
export type Comparison = {
  earlier: Passage
  later: Passage
  kind: 'Contradiction' | 'Reversal' | 'Tension'
  matched: boolean
  hook: string
  explanation: string
  context: string
}

export function passage(transcript: Segment[], range: Passage) {
  const lines = transcript.slice(range.first, range.last + 1)
  return { start: lines[0].start, end: lines.at(-1)!.end, text: lines.map((s) => s.text).join(' ') }
}

// Use the transcript's own boundaries. Only pad short utterances into
// surrounding footage when necessary to meet the renderer minimum.
export function comparisonClips(
  report: Pick<Report, 'transcript' | 'duration'>,
  pair: Pick<Comparison, 'earlier' | 'later' | 'hook'>,
): CustomClip[] {
  const { earlier, later } = pair
  const id = [earlier.first, earlier.last, later.first, later.last].join('-')
  const limit = Math.floor(report.duration * fps)
  return [earlier, later].map((range, index) => {
    const segment = passage(report.transcript, range)
    const startFrame = Math.max(0, Math.min(limit - fps, Math.floor(segment.start * fps)))
    const frames = Math.max(fps, Math.min(limit, Math.ceil(segment.end * fps)) - startFrame)
    if (limit < fps || frames > 60 * fps) throw new Error('Each passage must fit in a 60-second clip.')
    return {
      id: 'pair-' + id + '-' + index,
      title: pair.hook.trim().slice(0, 80) || 'Do these statements line up?',
      part: index === 0 ? 'Earlier' : 'Later',
      startFrame,
      frames,
      selected: true,
    }
  })
}
