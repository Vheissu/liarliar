import type { Frame } from './model'
import type { Tell } from './tells'

// Use things a viewer can catch in a short, silent clip. A pitch lift or a
// change from a long-running baseline would make for a bad question.
export const moves = {
  brow: 'Eyebrow flash',
  furrow: 'Brows draw together',
  smile: 'Mouth corners lift',
  both: 'Both shoulders rise',
  tilt: 'Head tilt',
  shake: 'Head shake',
  nod: 'Head nod',
  gaze: 'Gaze shift',
  burst: 'Blink burst',
  closure: 'Long blink',
  lips: 'Lip press',
  touch: 'Hand to face',
  shrug: 'One-sided shrug',
  rhythm: 'Rhythmic gestures',
}
export type Move = keyof typeof moves
export type Clip = { start: number; end: number; tell: Tell; answer: Move }
export type Round = Clip & { choices: Move[] }

function move(tell: Tell): Move | null {
  if (tell.kind === 'away') return 'gaze'
  return Object.hasOwn(moves, tell.kind) ? (tell.kind as Move) : null
}

// Both the tells and face runs are in playback order. Keep enough footage
// either side of the movement to see it start and stop, even near a cut.
export function gameClips(tells: Tell[], frames: Frame[], runs: Int32Array) {
  const clips: Clip[] = []
  const visible = tells.filter((t) => move(t) || t.kind === 'rebound')
  // A long gesture can extend past another event that peaks after it.
  // Split the free space between events, accounting for nested intervals.
  const nextStart = new Array<number>(visible.length + 1)
  nextStart[visible.length] = Infinity
  for (let i = visible.length - 1; i >= 0; i--) nextStart[i] = Math.min(visible[i].start, nextStart[i + 1])
  let first = 0,
    last = -1,
    previousEnd = -Infinity
  for (let i = 0; i < visible.length; i++) {
    if (i) previousEnd = Math.max(previousEnd, visible[i - 1].end)
    const tell = visible[i]
    const answer = move(tell)
    if (!answer) continue
    while (last + 1 < frames.length && frames[last + 1][0] <= tell.at) {
      first = ++last
      while (last + 1 < frames.length && runs[last + 1] === runs[first]) last++
    }
    if (!runs[first] || last < 0 || tell.start < frames[first][0] || tell.end > frames[last][0]) continue
    let start = Math.max(frames[first][0], Math.min(tell.start - 0.85, tell.at - 1.6))
    let end = Math.min(frames[last][0], Math.max(tell.end + 0.85, tell.at + 1.45))
    // Trim the lead-in or tail at competing moves. Drop ambiguous clips
    // instead of treating another detected move as an incorrect choice.
    start = Math.max(start, (previousEnd + tell.start) / 2)
    end = Math.min(end, (tell.end + nextStart[i + 1]) / 2)
    if (
      end - start < 1.6 ||
      start > tell.start ||
      end < tell.end ||
      tell.at - start < 0.25 ||
      end - tell.at < 0.25
    )
      continue
    clips.push({ start, end, tell, answer })
  }
  return clips
}

function shuffle<T>(source: T[], random: () => number) {
  const values = source.slice()
  for (let i = values.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[values[i], values[j]] = [values[j], values[i]]
  }
  return values
}

export function deal(clips: Clip[], random = Math.random): Round[] {
  const pool = shuffle(clips, random)
  const selected: Clip[] = []
  // Prefer a variety of cues and never repeat footage in a game.
  for (const distinct of [true, false]) {
    for (const clip of pool) {
      if (selected.length === 5) break
      if (
        selected.some(
          (c) => (distinct && c.answer === clip.answer) || (c.end > clip.start && c.start < clip.end),
        )
      )
        continue
      selected.push(clip)
    }
  }
  return selected.map((clip) => {
    const alternatives = (Object.keys(moves) as Move[]).filter((m) => m !== clip.answer)
    const choices = shuffle(alternatives, random).slice(0, 2)
    return { ...clip, choices: shuffle([clip.answer, ...choices], random) }
  })
}

export function tally(rounds: Round[], guesses: Move[]) {
  let points = 0,
    streak = 0,
    longest = 0
  for (let i = 0; i < guesses.length; i++) {
    if (guesses[i] === rounds[i].answer) {
      points++
      longest = Math.max(longest, ++streak)
    } else streak = 0
  }
  return { points, streak, longest }
}

export function movePoints(move: Move) {
  switch (move) {
    case 'brow':
    case 'furrow':
      return [33, 263, 105, 107, 334, 336]
    case 'smile':
    case 'lips':
      return [61, 291, 0, 17]
    case 'tilt':
    case 'nod':
    case 'shake':
      return [10, 152, 234, 454]
    case 'gaze':
    case 'closure':
    case 'burst':
      return [33, 263, 160, 153, 385, 373]
    default:
      return null
  }
}
// Fit one fixed crop around the whole movement. Following the landmark
// frame by frame would hide a nod or a shake and magnify tracking jitter.
export function replayZoom(
  move: Move,
  landmarks: Uint16Array,
  points: number[],
  first: number,
  last: number,
  sourceAspect: number,
  viewportAspect: number,
) {
  const ids = movePoints(move)
  if (!ids) return null
  const positions = ids.map((id) => points.indexOf(id))
  if (positions.includes(-1)) return null
  const w = Math.min(1, sourceAspect / viewportAspect),
    h = Math.min(1, viewportAspect / sourceAspect)
  let left = 1,
    right = 0,
    top = 1,
    bottom = 0
  for (let i = first; i <= last; i++)
    for (const position of positions) {
      const at = 2 * (i * points.length + position)
      if (!landmarks[at] || !landmarks[at + 1]) return null
      const x = 0.5 + (landmarks[at] / 10000 - 0.5) * w
      const y = 0.5 + (landmarks[at + 1] / 10000 - 0.5) * h
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
    }
  if (right <= left || bottom <= top) return null
  const scale = Math.min(3.2, 0.7 / (right - left), 0.55 / (bottom - top))
  if (scale < 1.12) return null
  const offset = (middle: number, target: number) =>
    Math.max(1 - scale, Math.min(0, target - scale * middle))
  return { scale, x: offset((left + right) / 2, 0.5), y: offset((top + bottom) / 2, 0.46) }
}
