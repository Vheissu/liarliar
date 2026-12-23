import { compareProfiles, profile, type Change, type Profile } from './baseline.ts'
import type { SpeakerTurn } from './behaviour'
import { atTime } from './frames.ts'
import type { Frame, Segment } from './model'
import type { Risk } from './risk'
import type { Tell } from './tells'
import { readTranscript, type Sentence } from './words.ts'

// Former CIA interviewers teach two rules in “Spy the Lie”. Only count a
// reaction that starts within five seconds of the question, and only when two
// or more different signs land together.
export const reactionSeconds = 5
export const clusterSize = 2

export type Question = {
  start: number
  // The last word of the question. The reaction window opens here.
  end: number
  text: string
  // A hot seat question knows when the next one appeared.
  next?: number
  control?: boolean
  reply?: { start: number; end: number; text: string }
}
export type Reaction = Question & {
  number: number
  until: number
  tells: Tell[]
  // Seconds between the question and the first word back.
  delay?: number
  peak: number
  // The most signals outside their usual range at once.
  shifts: number | null
  // The answer against the chosen baseline.
  changes: Change[]
  visible: boolean
}

const tag = /^(?:right|yeah|yes|no|okay|ok|correct|really|huh|you know|isn['’]t it|is that right)\W*$/i
const words = (text: string) => text.split(/\s+/).filter((w) => /\w/.test(w)).length
const isQuestion = (s: Sentence) =>
  s.asked && !tag.test(s.text) && words(s.text) >= 3 && !/, (?:right|yeah|okay|correct)\?\W*$/i.test(s.text)

export function findQuestions(transcript: Segment[], turns: SpeakerTurn[] = transcript): Question[] {
  const { sentences, time } = readTranscript(transcript, turns)
  const found: Question[] = []
  for (let i = 0; i < sentences.length; i++) {
    if (!isQuestion(sentences[i])) continue
    let last = i
    while (last + 1 < sentences.length && sentences[last + 1].asked) {
      const next = sentences[last + 1]
      if (next.speaker !== sentences[i].speaker) break
      last++
    }
    const asker = sentences[i].speaker
    const answer = sentences[last + 1]
    const end = time(sentences[last].to - 1)
    // With labels, someone else has to take over. A speaker who carries on
    // was asking rhetorically or setting up their own point.
    const start = answer && time(answer.from)
    const answered =
      answer && start - end < 8 && (asker ? !!answer.speaker && answer.speaker !== asker : true)
    if (answered) {
      let to = last + 1
      while (
        to + 1 < sentences.length &&
        sentences[to + 1].speaker === answer.speaker &&
        !(answer.speaker == null && isQuestion(sentences[to + 1])) &&
        time(sentences[to + 1].from) - start < 30
      )
        to++
      found.push({
        start: time(sentences[i].from),
        end,
        text: sentences
          .slice(i, last + 1)
          .map((s) => s.text)
          .join(' '),
        reply: {
          start,
          end: time(sentences[to].to - 1),
          text: sentences
            .slice(last + 1, to + 1)
            .map((s) => s.text)
            .join(' '),
        },
      })
    }
    i = last
  }
  return found
}

// Without a transcript, listen for the first quarter second of steady voice.
function firstVoice(frames: Frame[], from: number, to: number) {
  let began: number | null = null
  for (let i = atTime(frames, from); i < frames.length && frames[i][0] < to; i++) {
    const [t, pitch] = frames[i]
    if (t < from) continue
    if (pitch == null) began = null
    else {
      began ??= t
      if (t - began >= 0.24) return began - from
    }
  }
  return undefined
}

export function reactions(
  questions: Question[],
  tells: Tell[],
  frames: Frame[],
  risk: Pick<Risk, 'runs' | 'scores'>,
  readings: ({ count: number | null } | null)[] = [],
  usual: Profile | null = null,
): Reaction[] {
  const last = frames.at(-1)?.[0] ?? 0
  // Warm-up questions keep their own count, so the real ones start at 1.
  let warm = 0,
    real = 0
  return questions.map((q) => {
    const until = Math.min(last, q.end + reactionSeconds, q.next ?? Infinity)
    // Rates need more than five seconds. Give them the opening of the answer,
    // or all of it when a recording says where it stops.
    const answer = { start: q.end, end: Math.min(last, q.next ?? q.end + 15) }
    const kinds = new Map<string, Tell>()
    for (const t of tells) {
      if (t.at < q.end - 0.25 || t.at > until || t.group === 'In sync') continue
      // Two blinks are one sign. A blink and a shrug are two.
      if (!kinds.has(t.kind)) kinds.set(t.kind, t)
    }
    let peak = -1,
      seen = 0,
      shifts: number | null = null
    const a = atTime(frames, q.end),
      b = atTime(frames, until)
    for (let n = a; n <= b; n++) {
      if (risk.runs[n]) seen++
      peak = Math.max(peak, risk.scores[n])
      const count = readings[n]?.count
      if (count != null) shifts = Math.max(shifts ?? 0, count)
    }
    return {
      ...q,
      number: q.control ? ++warm : ++real,
      until,
      tells: [...kinds.values()].sort((x, y) => x.at - y.at),
      delay: q.next ? firstVoice(frames, q.end, q.next) : q.reply && Math.max(0, q.reply.start - q.end),
      peak,
      shifts,
      changes: usual ? compareProfiles(profile(frames, risk.runs, answer), usual) : [],
      visible: seen > 0.4 * (b - a + 1),
    }
  })
}

export const isCluster = (r: Reaction) => r.tells.length >= clusterSize

export function rankReactions(items: Reaction[]) {
  return [...items].sort(
    (a, b) =>
      b.tells.length - a.tells.length ||
      b.peak - a.peak ||
      (b.delay ?? 0) - (a.delay ?? 0) ||
      a.end - b.end,
  )
}
