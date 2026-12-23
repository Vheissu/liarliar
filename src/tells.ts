import type { EyeTrack } from './eyes'
import { gazeTells } from './gaze.ts'
import { expressionReader, expressionTells } from './expressions.ts'
import { wordTells } from './words.ts'
import type { Analysis, Answer, Frame, Segment } from './model'
import type { SpeakerTurn } from './behaviour'

export type TellGroup = 'Mismatch' | 'Words' | 'Voice' | 'Eyes' | 'Face' | 'Body' | 'In sync'
export type Tell = {
  kind: string
  group: TellGroup
  title: string
  detail: string
  start: number
  at: number
  end: number
  word?: string
  segment?: number
  // The words that set off a tell in the transcript.
  phrase?: string
  voiceChange?: boolean
  gaze?: { direction: string; x: number; y: number; onset: number; returned: boolean }
}
type Add = (event: Tell) => void

// Positions in the frame table. Older six-column recordings still support gaze and stillness.
const YAW = 3,
  BODY = 4,
  LEFT = 6,
  RIGHT = 7,
  SHOULDER_L = 8,
  SHOULDER_R = 9,
  DISTANCE = 10,
  PITCH = 11,
  BLINK = 12,
  PRESS = 13,
  JAW = 14
const degrees = (v: number) => Math.round(v) + '°'
function median(numbers: number[]) {
  if (!numbers.length) return NaN
  numbers.sort((a, b) => a - b)
  const j = numbers.length >> 1
  return (numbers[j] + numbers[(numbers.length - 1) >> 1]) / 2
}
function values(rows: Frame[], col: number) {
  return rows.map((f) => f[col]).filter((v): v is number => v != null && Number.isFinite(v))
}
function typical(rows: Frame[], col: number, coverage = 0.8) {
  const vs = values(rows, col)
  return vs.length >= Math.max(2, rows.length * coverage) ? median(vs) : NaN
}
function span(v: number[]) {
  return v.length ? Math.max(...v) - Math.min(...v) : 0
}
function locate(rows: Frame[], time: number) {
  let a = 0,
    b = rows.length
  while (a < b) {
    const mid = (a + b) >>> 1
    if (rows[mid][0] < time) a = mid + 1
    else b = mid
  }
  return a
}

// Look for two *opposing* legs with a turning point near the word. Turning to face
// someone else and back also reverses, so a nod or shake has to stay mostly on
// its own axis, stay small and finish near where it started.
const least = { [YAW]: 7, [PITCH]: 6 }
// A shake covers more degrees than a nod, so weigh them on their own scales.
const scale = { [YAW]: 6, [PITCH]: 4 }
function reversal(rows: Frame[], col: typeof YAW | typeof PITCH, word: Answer) {
  if (rows.length < 6 || rows.some((r) => r[col] == null)) return null
  const other = col === YAW ? PITCH : YAW
  const v = rows.map((_r, i) => median(values(rows.slice(Math.max(0, i - 1), i + 2), col)))
  const around = (a: number, b: number) =>
    median(v.filter((_, i) => rows[i][0] > a - 0.001 && rows[i][0] < b + 0.001))
  let best = null
  for (let k = 2; k < v.length - 2; k++) {
    const at = rows[k][0]
    if (at < word.start - 0.28 || at > word.end + 0.38) continue
    for (const sign of [1, -1]) {
      let before = 0,
        after = 0,
        a = k,
        b = k
      for (let i = k - 1; i >= 0 && at - rows[i][0] <= 0.48; i--) {
        const delta = (v[k] - v[i]) * sign
        if (delta > before) {
          before = delta
          a = i
        }
      }
      for (let i = k + 1; i < v.length && rows[i][0] - at <= 0.48; i++) {
        const delta = (v[k] - v[i]) * sign
        if (delta > after) {
          after = delta
          b = i
        }
      }
      const size = Math.min(before, after),
        most = Math.max(before, after)
      const start = rows[a][0],
        end = rows[b][0]
      if (size < least[col] || most > 30 || size < most * 0.48 || end - start < 0.18) continue
      if (start > word.end + 0.1 || end < word.start - 0.1 || (best && size <= best.size)) continue
      const across = span(values(rows.slice(a, b + 1), other)) / scale[other]
      const drift = Math.abs(around(start - 0.35, start) - around(end, end + 0.35))
      if (across * 1.25 > size / scale[col] || drift > size * 1.2) continue
      best = { size, start, end, at }
    }
  }
  return best
}

function answers(rows: Frame[], words: Answer[], add: Add) {
  for (const word of words) {
    const start = word.start,
      end = word.end,
      centre = (start + end) / 2
    if (centre < rows[0][0] || centre > rows.at(-1)![0] || end - start > 1.25) continue
    const clip = rows.slice(locate(rows, start - 0.53), locate(rows, end + 0.72))
    const jaw = values(
      clip.filter((r) => r[0] >= start - 0.18 && r[0] <= end + 0.2),
      JAW,
    )
    // Reject static listening faces. This cannot guarantee speaker identity.
    if (jaw.length < 3 || span(jaw) < 0.032 || Math.max(...jaw) < 0.045) continue
    const shake = reversal(clip, YAW, word)
    const nod = reversal(clip, PITCH, word)
    const strengthX = (shake?.size ?? 0) / scale[YAW],
      strengthY = (nod?.size ?? 0) / scale[PITCH]
    if (Math.max(strengthX, strengthY) < 1.25 * Math.min(strengthX, strengthY)) continue
    const side = strengthX > strengthY
    const movement = side ? shake : nod
    if (!movement) continue
    const negative = ['no', 'nope', 'nah', 'never'].includes(word.word)
    const agrees = side === negative
    add({
      kind: side ? 'shake' : 'nod',
      group: agrees ? 'In sync' : 'Mismatch',
      word: word.word,
      segment: word.segment,
      title: '“' + word.word + '” with a ' + (side ? 'head shake' : 'nod'),
      detail:
        (side ? 'Side-to-side' : 'Vertical') +
        ' movement reversed by ' +
        degrees(movement.size) +
        ' near the word “' +
        word.word +
        '”.',
      start: Math.min(start, movement.start),
      at: start,
      end: Math.max(end, movement.end),
    })
  }
}

function eyelids(rows: Frame[], add: Add) {
  let closing: number | null = null,
    open = false,
    strongest = 0,
    shutFrames = 0,
    totalFrames = 0,
    upright = NaN
  const blinks: number[] = []
  let tilts: number[] = []
  for (const row of rows) {
    const t = row[0],
      v = row[BLINK]
    if (v == null || Math.abs(row[YAW]!) > 46) {
      open = false
      closing = null
      blinks.length = 0
      continue
    }
    if (v >= 0.43 && open && closing == null) {
      closing = t
      strongest = shutFrames = totalFrames = 0
      tilts = []
    }
    if (closing != null && v > 0.21) {
      totalFrames++
      strongest = Math.max(strongest, v)
      if (v >= 0.56 && row[2] == null) shutFrames++
      tilts.push(row[PITCH] ?? NaN)
    }
    if (v > 0.21) continue
    if (closing != null && t - closing >= 0.055 && t - closing <= 0.48) {
      const last = blinks.at(-1),
        prev = blinks.at(-2)
      if (last != null && prev != null && closing - last <= 1.6 && last - prev >= 4) {
        add({
          kind: 'rebound',
          group: 'Eyes',
          title: 'Blink pause and return',
          start: last,
          at: closing,
          end: t,
          detail:
            'After a ' +
            (last - prev).toFixed(1) +
            ' s gap, two blinks landed within ' +
            (closing - last).toFixed(1) +
            ' s.',
        })
      } else if (prev != null && closing - prev < 2) {
        add({
          kind: 'burst',
          group: 'Eyes',
          title: 'Blink burst',
          start: prev,
          at: closing,
          end: t,
          detail: 'Three blinks in ' + (closing - prev).toFixed(1) + ' s.',
        })
      }
      blinks.push(closing)
    }
    if (closing != null && t - closing > 0.48) {
      blinks.length = 0
      // Lids drop when someone looks down at their notes too.
      const bowed = median(tilts)
      if (
        t - closing >= 0.55 &&
        t - closing <= 2.5 &&
        strongest >= 0.65 &&
        shutFrames >= 0.7 * totalFrames &&
        !(bowed >= 24 || (bowed >= 18 && bowed - upright >= 5))
      ) {
        add({
          kind: 'closure',
          group: 'Eyes',
          title: 'Long blink',
          start: closing,
          at: (closing + t) / 2,
          end: t,
          detail: 'Both eyelids dropped for ' + (t - closing).toFixed(2) + ' s before reopening.',
        })
      }
    }
    closing = null
    open = true
    upright = row[PITCH] ?? NaN
  }
}

// An arm coming up takes its shoulder with it. Hands further than 1.7 shoulder
// widths from the nose are in a lap or out of shot, and anything nearer has to rest.
function handsQuiet(rows: Frame[]) {
  if (rows.some((r) => Math.max(r[LEFT] ?? 0, r[RIGHT] ?? 0) > 55)) return false
  const raised = values(rows, DISTANCE).filter((v) => v < 170)
  return (
    !raised.length || (raised.length > rows.length * 0.9 && Math.min(...raised) > 70 && span(raised) < 25)
  )
}

function gestures(rows: Frame[], add: Add) {
  if (rows.length < 5) return
  const last = rows.at(-1)![0]
  const window = (a: number, b: number) => rows.slice(locate(rows, a), locate(rows, b))
  for (let t = rows[0][0] + 0.85; t < last - 0.25; t += 0.15) {
    const prior = window(t - 0.85, t - 0.1)
    const now = window(t, t + 0.25)
    const later = window(t + 0.3, t + 0.55)
    const hand = typical(now, DISTANCE, 0.65)
    const pressure = typical(now, PRESS)
    // Saying “m”, “b” or “p” closes the lips too, but only for a moment. A hand
    // over the mouth hides them.
    if (
      pressure >= 0.28 &&
      pressure - typical(prior, PRESS) > 0.16 &&
      typical(now, JAW) < 0.035 &&
      typical(later, PRESS) >= 0.22 &&
      typical(later, JAW) < 0.035 &&
      !(hand < 45)
    ) {
      add({
        kind: 'lips',
        group: 'Face',
        title: 'Lips pressed together',
        detail: 'The lip press reading rose while the jaw stayed closed for about half a second.',
        start: t - 0.15,
        at: t + 0.1,
        end: t + 0.5,
      })
    }
    // A gesture can sweep past the face. Wait for the hand to stay.
    if (
      hand < 33 &&
      typical(prior, DISTANCE, 0.4) > 50 &&
      typical(window(t + 0.4, t + 0.65), DISTANCE, 0.5) < 42
    ) {
      add({
        kind: 'touch',
        group: 'Face',
        title: 'Hand moves towards face',
        start: t - 0.6,
        at: t + 0.1,
        end: t + 0.65,
        detail:
          'The nearest visible hand moved to within ' +
          Math.round(hand) +
          '% of a shoulder width of the nose in the image.',
      })
    }
    const l = typical(now, SHOULDER_L) - typical(prior, SHOULDER_L)
    const r = typical(now, SHOULDER_R) - typical(prior, SHOULDER_R)
    if (
      Math.max(l, r) > 7 &&
      Math.abs(l - r) > 8 &&
      Math.abs(Math.min(l, r)) < 4 &&
      span(values(window(t - 0.5, t + 0.25), YAW)) < 9
    ) {
      const col = l > r ? SHOULDER_L : SHOULDER_R
      const rest = typical(prior, col)
      const back = window(t + 0.25, t + 1.4).find((f) => f[col] != null && Math.abs(f[col] - rest) < 3)
      if (back && handsQuiet(window(t - 0.6, back[0])))
        add({
          kind: 'shrug',
          group: 'Body',
          title: 'One-sided shrug',
          start: t - 0.25,
          at: t + 0.1,
          end: back[0],
          detail:
            'One shoulder rose by ' +
            Math.round(Math.max(l, r)) +
            '% of shoulder width and settled while the other stayed close to baseline.',
        })
    }
  }
}

// The top of each hand movement, with a new list wherever the wrist goes missing.
function beats(rows: Frame[], col: number) {
  const lists: { t: number; speed: number }[][] = [[]]
  let low = Infinity
  let top: { t: number; speed: number } | null = null
  for (const row of rows) {
    const speed = row[col]
    if (speed == null) {
      lists.push([])
      low = Infinity
      top = null
    } else if (top) {
      if (speed > top.speed) top = { t: row[0], speed }
      else if (speed < top.speed / 2) {
        lists.at(-1)!.push(top)
        low = speed
        top = null
      }
    } else {
      low = Math.min(low, speed)
      if (speed >= 55 && speed > low * 2) top = { t: row[0], speed }
    }
  }
  return lists
}

// Truth tellers made more of these in one study, so they never add to the score.
function rhythm(rows: Frame[], add: Add) {
  for (const col of [LEFT, RIGHT])
    for (const list of beats(rows, col))
      for (let i = 3; i < list.length; i++) {
        const four = list.slice(i - 3, i + 1)
        const gap = (four[3].t - four[0].t) / 3
        const speeds = four.map((b) => b.speed)
        const even = four
          .slice(1)
          .every((b, k) => Math.abs(b.t - four[k].t - gap) <= Math.max(0.09, gap * 0.22))
        if (gap < 0.22 || gap > 0.85 || !even || Math.max(...speeds) > Math.min(...speeds) * 2.6) continue
        const during = rows.slice(locate(rows, four[0].t), locate(rows, four[3].t))
        if (values(during, 1).length < during.length * 0.3) continue
        add({
          kind: 'rhythm',
          group: 'In sync',
          title: 'Rhythmic hand gestures',
          start: four[0].t,
          at: four[1].t,
          end: four[3].t,
          detail: 'Four even wrist movements about ' + gap.toFixed(1) + ' s apart while someone spoke.',
        })
      }
}

// A lively voice rises all the time. Only count a level it rarely reached lately.
function highFor(rows: Frame[]) {
  const heard = values(rows, 1).sort((a, b) => a - b)
  return heard.length < 40 ? 0 : heard[Math.floor(heard.length * 0.9)]
}

function activity(rows: Frame[], add: Add) {
  const last = rows.at(-1)![0]
  for (let t = rows[0][0] + 2.5; t < last - 1.35; t += 0.25) {
    const past = rows.slice(locate(rows, t - 2.5), locate(rows, t))
    const next = rows.slice(locate(rows, t), locate(rows, t + 1.4))
    const earlier = typical(past, BODY),
      speed = typical(next, BODY)
    if (
      earlier >= 6 &&
      speed < earlier * 0.35 &&
      span(values(next, YAW)) < 4 &&
      span(values(next, PITCH)) < 4 &&
      span(values(past, YAW)) >= 7
    ) {
      add({
        kind: 'freeze',
        group: 'Body',
        title: 'Posture goes still',
        start: t,
        at: t + 0.7,
        end: t + 1.35,
        detail:
          'Head movement settled and median shoulder speed dropped ' +
          Math.round(100 * (1 - speed / earlier)) +
          '% over 1.4 s.',
      })
    }
    for (const col of [LEFT, RIGHT]) {
      const base = typical(past, col),
        recent = typical(next, col, 0.9)
      if (base > 38 && recent < Math.min(14, base * 0.3)) {
        add({
          kind: 'quiet',
          group: 'Body',
          title: 'Hand gestures slow',
          start: t,
          at: t + 0.7,
          end: t + 1.35,
          detail:
            'A tracked wrist slowed ' +
            Math.round(100 * (1 - recent / base)) +
            '% relative to the shoulders and stayed visible.',
        })
      }
    }
    const pitch = typical(past, 1, 0.4),
      current = typical(next, 1, 0.55)
    if (
      current > pitch * 1.32 &&
      current < pitch * 1.8 &&
      current - pitch > 30 &&
      current > highFor(rows.slice(locate(rows, t - 20), locate(rows, t)))
    ) {
      add({
        kind: 'pitch',
        group: 'Voice',
        title: 'Pitch lifts',
        start: t,
        at: t + 0.6,
        end: t + 1.35,
        detail:
          'Median pitch rose from ' +
          Math.round(pitch) +
          ' to ' +
          Math.round(current) +
          ' Hz and stayed higher for 1.4 s.',
      })
    }
  }
}

// Use agreement between the speaker timestamps and the pitch track. A
// missing frequency alone can simply be an unvoiced consonant.
function pauses(rows: Frame[], turns: SpeakerTurn[], add: Add) {
  const start = rows[0][0],
    end = rows.at(-1)![0]
  for (let i = 1; i < turns.length; i++) {
    const left = turns[i - 1],
      right = turns[i]
    if (left.end < start + 0.35 || right.start > end - 0.35) continue
    const gap = right.start - left.end
    if (gap < 0.8 || gap > 2.5 || !left.speaker || left.speaker !== right.speaker) continue
    if (
      turns.some(
        (t) => t.start < right.start + 0.35 && t.end > left.end - 0.35 && t.speaker !== left.speaker,
      )
    )
      continue
    const within = (a: number, b: number) => rows.slice(locate(rows, a), locate(rows, b))
    const middle = within(left.end + 0.1, right.start - 0.1)
    if (middle.length < 4 || values(middle, 1).length > middle.length * 0.1) continue
    const speaking = (clip: Frame[]) =>
      values(clip, 1).length >= Math.max(2, clip.length * 0.25) && span(values(clip, JAW)) > 0.035
    if (!speaking(within(left.end - 0.35, left.end)) || !speaking(within(right.start, right.start + 0.35)))
      continue
    add({
      kind: 'pause',
      group: 'Voice',
      title: 'Mid-speech pause',
      start: left.end,
      at: right.start,
      end: right.start + 0.35,
      detail:
        'The same voice resumes after a ' +
        gap.toFixed(1) +
        ' s gap. The jaw moves on both sides of the pause.',
    })
  }
}

// "No creativity" and "yeah, no" do not express unambiguous answers.
function answerInContext(answer: Answer, text: string) {
  if (/\b(?:yeah|yes|yep)[, ]+(?:no|nah|nope)\b|\b(?:yes or no|no or yes)\b/i.test(text)) return false
  if (
    answer.word === 'no' &&
    text &&
    !/\bno(?:[.,!?…]|$|\s+(?:I|we|you|he|she|they|it|that|there|no)\b)/i.test(text)
  )
    return false
  return true
}

export const tellFilters = {
  Words: {
    Vouching: ['oath', 'honesty', 'character'],
    Dodging: ['stall', 'echo', 'counter', 'referral'],
    'Gaps and memory': ['memory', 'closer', 'bridge', 'started'],
    'Denial and distance': ['denial', 'distance'],
    Hedging: ['hedging'],
  },
  Eyes: {
    'Gaze shifts': ['gaze', 'away'],
    'Steady gaze': ['steady'],
    Blinks: ['burst', 'rebound', 'closure'],
  },
  Face: { Brows: ['brow', 'furrow'], Mouth: ['smile', 'lips'] },
  Body: { 'Head tilt': ['tilt'], Shoulders: ['shrug', 'both'] },
} satisfies Partial<Record<TellGroup, Record<string, string[]>>>

export function parentGroup(filter: string) {
  return Object.entries(tellFilters).find(([, options]) => Object.hasOwn(options, filter))?.[0] ?? filter
}
const subgroups: Record<string, string[]> = Object.assign({}, ...Object.values(tellFilters))
export function filterTells(tells: Tell[], filter: string) {
  if (filter === 'All tells') return tells
  const kinds = subgroups[filter]
  return tells.filter((t) => (kinds ? kinds.includes(t.kind) : t.group === filter))
}

// Keep every movement detector inside a continuous, in-focus face track. Word
// tells need no face, only a frame that belongs to the chosen person.
export function findTells(
  frames: Frame[],
  runs: Int32Array,
  answersTimed: Answer[],
  transcript: Segment[],
  turns: SpeakerTurn[] = transcript,
  eyes?: EyeTrack,
  geometry?: Analysis,
  mask?: Uint8Array,
) {
  const read = geometry && expressionReader(geometry)
  const byTime = new Map(transcript.map((s) => [s.start, s.text]))
  const words = answersTimed.filter((word) => answerInContext(word, byTime.get(word.segment) ?? ''))
  const events: Tell[] = []
  let word = 0
  let phrase = 0
  for (let i = 0; i < frames.length;) {
    if (!runs[i]) {
      i++
      continue
    }
    let j = i + 1
    while (j < frames.length && runs[j] === runs[i] && frames[j][0] - frames[j - 1][0] <= 0.16) j++
    const rows = frames.slice(i, j)
    const a = rows[0][0],
      b = rows.at(-1)![0]
    const latest = new Map<string, number>()
    const add: Add = (event) => {
      const id = event.word ? 'answer' : event.kind
      if (event.at - (latest.get(id) ?? -Infinity) < (id === 'answer' ? 0.55 : 3)) return
      if (event.kind === 'pitch') {
        // Do not compare a listener's voice with the next speaker's pitch.
        const talkers = turns.filter((t) => t.speaker && t.start < event.end && t.end > event.start - 2.5)
        if (new Set(talkers.map((t) => t.speaker)).size > 1) return
      }
      latest.set(id, event.at)
      if (event.word) {
        const labels = turns.filter(
          (t) => t.speaker && t.start <= event.end + 0.12 && t.end >= event.start - 0.12,
        )
        event.voiceChange = new Set(labels.map((t) => t.speaker)).size > 1
      }
      events.push({
        ...event,
        start: Math.max(a, event.start),
        at: Math.max(a, event.at),
        end: Math.min(b, event.end),
      })
    }
    while (word < words.length && words[word].end < a) word++
    let end = word
    while (end < words.length && words[end].start <= b) end++
    answers(rows, words.slice(word, end), add)
    eyelids(rows, add)
    gazeTells(rows, eyes, i, add)
    if (read)
      expressionTells(rows, i, read, (tell) => {
        const during = rows.slice(locate(rows, tell.start - 0.3), locate(rows, tell.end))
        if (tell.kind !== 'both' || handsQuiet(during)) add(tell)
      })
    gestures(rows, add)
    rhythm(rows, add)
    activity(rows, add)
    pauses(rows, turns, add)
    while (phrase < transcript.length && transcript[phrase].start < a) phrase++
    for (; phrase < transcript.length && transcript[phrase].start <= b; phrase++) {
      const reply = transcript[phrase],
        question = transcript[phrase - 1]
      if (!question || !question.text.trim().endsWith('?') || question.end < a) continue
      const gap = reply.start - question.end
      if (gap >= 1.5 && gap <= 6 && (!question.speaker || question.speaker !== reply.speaker)) {
        add({
          kind: 'delay',
          group: 'Voice',
          title: 'Pause before replying',
          start: question.end,
          at: reply.start,
          end: reply.start + 0.5,
          detail: 'The transcript leaves ' + gap.toFixed(1) + ' s between the question and the next words.',
        })
      }
    }
    i = j
  }
  for (const tell of wordTells(transcript, turns)) {
    const frame = locate(frames, tell.at + 0.00001) - 1
    if (!mask || mask[Math.max(0, frame)]) events.push(tell)
  }
  return events.sort((a, b) => a.at - b.at)
}
