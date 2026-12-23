import { atTime } from './frames.ts'
import type { Behaviour } from './behaviour'
import type { Frame } from './model'
import type { Tell } from './tells'

// A stretch of easy conversation to compare everything else with. Examiners
// call these control questions: a name, a job, the trip here.
export type Range = { start: number; end: number }
export const minBaseline = 5
export const maxBaseline = 180

export const measures = {
  pitch: { title: 'Voice pitch', unit: 'Hz', group: 'Voice', more: 'Higher voice', less: 'Lower voice' },
  blinks: {
    title: 'Blinks',
    unit: 'a minute',
    group: 'Eyes',
    more: 'More blinking',
    less: 'Less blinking',
  },
  gaze: {
    title: 'Eye movement',
    unit: '%/s',
    group: 'Eyes',
    more: 'Busier eyes',
    less: 'Stiller eyes',
  },
  head: { title: 'Head movement', unit: '°/s', group: 'Face', more: 'Busier head', less: 'Stiller head' },
  body: { title: 'Body movement', unit: '%/s', group: 'Body', more: 'Busier body', less: 'Stiller body' },
  hands: {
    title: 'Hand movement',
    unit: '%/s',
    group: 'Body',
    more: 'Busier hands',
    less: 'Stiller hands',
  },
} as const
export type Measure = keyof typeof measures
export type Profile = Record<Measure, number | null>

function median(numbers: number[]) {
  if (!numbers.length) return null
  numbers.sort((a, b) => a - b)
  const j = numbers.length >> 1
  return (numbers[j] + numbers[(numbers.length - 1) >> 1]) / 2
}

// The same lid thresholds as the blink detector. A blink cut off by a glance
// at the floor or the end of a shot doesn’t count.
export function blinkTimes(frames: Frame[], from = 0, to = frames.length) {
  const times: number[] = []
  let closing: number | null = null,
    open = false
  for (let i = from; i < to; i++) {
    const t = frames[i][0],
      lid = frames[i][12]
    if (lid == null || frames[i][5]) {
      closing = null
      open = false
    } else if (lid >= 0.43) {
      if (open && closing == null) closing = t
    } else if (lid <= 0.21) {
      if (closing != null && t - closing >= 0.055 && t - closing <= 0.48) times.push(closing)
      closing = null
      open = true
    }
  }
  return times
}

// Travel per second between 200 ms averages, so landmark jitter doesn’t add up.
function travel(frames: Frame[], runs: Int32Array, a: number, b: number, col: number) {
  let distance = 0,
    time = 0
  let previous = null as { value: number; t: number; run: number } | null
  for (let i = a; i < b;) {
    const start = frames[i][0],
      run = runs[i],
      values: number[] = []
    let j = i
    while (j < b && frames[j][0] < start + 0.2 && runs[j] === run) {
      const v = frames[j][col]
      if (v != null) values.push(v)
      j++
    }
    const value = run && values.length >= 2 ? values.reduce((x, y) => x + y) / values.length : null
    if (value != null && previous?.run === run) {
      distance += Math.abs(value - previous.value)
      time += start - previous.t
    }
    previous = value == null ? null : { value, t: start, run }
    i = j
  }
  return time >= 1.5 ? distance / time : null
}

export function profile(frames: Frame[], runs: Int32Array, range: Range): Profile {
  const a = atTime(frames, range.start),
    b = Math.min(frames.length, atTime(frames, range.end) + 1)
  const pitch: number[] = [],
    body: number[] = [],
    hands: number[] = []
  let seen = 0
  for (let i = a; i < b; i++) {
    if (!runs[i]) continue
    const f = frames[i]
    if (i > a && runs[i - 1] === runs[i]) seen += f[0] - frames[i - 1][0]
    if (f[1] != null) pitch.push(f[1])
    if (f[4] != null) body.push(f[4])
    const wrist = Math.max(f[6] ?? -1, f[7] ?? -1)
    if (wrist >= 0) hands.push(wrist)
  }
  const blinks = blinkTimes(frames, a, b).filter((t) => runs[atTime(frames, t)]).length
  const lids = frames[a]?.length > 12
  return {
    pitch: pitch.length >= 10 ? median(pitch) : null,
    blinks: seen >= 4 && lids ? (blinks * 60) / seen : null,
    gaze: travel(frames, runs, a, b, 2),
    head: travel(frames, runs, a, b, 3),
    body: body.length >= 15 ? median(body) : null,
    hands: hands.length >= 15 ? median(hands) : null,
  }
}

// Changes this small come and go without meaning. Below them, report no change.
const floors: Record<Measure, number> = { pitch: 8, blinks: 6, gaze: 3, head: 3, body: 3, hands: 8 }

export type Change = { measure: Measure; now: number; usual: number; ratio: number; notable: boolean }

export function compareProfiles(now: Profile, usual: Profile): Change[] {
  return (Object.keys(measures) as Measure[]).flatMap((measure) => {
    const a = now[measure],
      b = usual[measure]
    if (a == null || b == null) return []
    // A still baseline would turn any movement into a huge multiple.
    const base = Math.max(b, floors[measure])
    const ratio = Math.max(a, floors[measure] / 2) / base
    const limit = measure === 'pitch' ? 1.12 : 1.6
    const notable = Math.abs(a - b) >= floors[measure] && (ratio >= limit || ratio <= 1 / limit)
    return [{ measure, now: a, usual: b, ratio, notable }]
  })
}

// Suggest a stretch where one person talks in a single shot and nothing was
// flagged. Earlier is better: interviews tend to open with the easy part.
export function calmStretch(
  frames: Frame[],
  behaviour: Pick<Behaviour, 'runs' | 'readings'>,
  tells: Tell[],
  length = 20,
): Range | null {
  const { runs, readings } = behaviour
  const duration = frames.at(-1)?.[0] ?? 0
  const flagged = tells.filter((t) => t.group !== 'In sync').map((t) => [t.start, t.end])
  let best: { cost: number; range: Range } | null = null
  for (const size of [length, 12, 8]) {
    for (let start = 0; start + size <= duration + 0.04; start += 1) {
      const a = atTime(frames, start + 0.0001),
        b = atTime(frames, start + size)
      if (!runs[a] || runs[a] !== runs[b]) continue
      let voiced = 0,
        shifted = 0,
        low = Infinity,
        high = -Infinity,
        whole = true
      for (let i = a; i <= b; i++) {
        if (runs[i] !== runs[a]) {
          whole = false
          break
        }
        if (frames[i][1] != null) voiced++
        const jaw = frames[i][14]
        if (jaw != null) {
          low = Math.min(low, jaw)
          high = Math.max(high, jaw)
        }
        shifted += readings[i]?.count ?? 0
      }
      const count = b - a + 1
      // Listening faces are calm too, but they say little about how they talk.
      if (!whole || voiced < count * 0.3 || (high > -Infinity && high - low < 0.05)) continue
      const hits = flagged.filter(([x, y]) => x < start + size && y > start).length
      const cost = hits * 10 + (shifted / count) * 3 + (start / duration) * 2
      if (!best || cost < best.cost) best = { cost, range: { start: frames[a][0], end: frames[b][0] } }
    }
    if (best) return best.range
  }
  return null
}

export function validBaseline(range: Range, duration: number) {
  const length = range.end - range.start
  if (!(range.start >= 0) || range.end > duration + 0.05) throw new Error('Choose times within the video.')
  if (length <= 0) throw new Error('The end has to come after the start.')
  if (length < minBaseline) throw new Error('Choose at least ' + minBaseline + ' seconds.')
  if (length > maxBaseline) throw new Error('Choose up to three minutes.')
  return { start: range.start, end: Math.min(range.end, duration) }
}
