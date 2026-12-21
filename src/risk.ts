import { combinations, onset, finish, type Combination, type WindowSeconds } from './combinations.ts'
import type { Behaviour } from './behaviour'
import type { Frame } from './model'
import type { Tell } from './tells'

export type Moment = Pick<Combination, 'start' | 'end' | 'at'>
export type Driver = Moment & {
  tells: Tell[]
  patterns: Combination['patterns']
  bonuses: Record<string, number>
  total: number
}
export type Risk = {
  runs: Int32Array
  scores: Int16Array
  drivers: (Driver | undefined)[]
  peaks: number[]
  seconds: WindowSeconds
}

export const rules = {
  first: 12,
  additional: 20,
  channel: 6,
  mismatch: 12,
  overlap: 10,
  sequence: 6,
  shift: 4,
  fadeSeconds: 2,
}

function driver(tells: Tell[], combination?: Combination): Driver {
  const start = combination?.overlap ? Math.max(...tells.map(onset)) : onset(tells.at(-1)!)
  const end = combination?.overlap ? Math.min(...tells.map(finish)) : finish(tells.at(-1)!)
  const patterns = combination?.patterns ?? []
  const bonuses = {
    'First tell': rules.first,
    'Additional tells': (tells.length - 1) * rules.additional,
    'Additional channels': (new Set(tells.map((t) => t.group)).size - 1) * rules.channel,
    'Word and gesture mismatch': tells.some((t) => t.group === 'Mismatch' && !t.voiceChange)
      ? rules.mismatch
      : 0,
    'Shared time': combination?.overlap ? rules.overlap : 0,
    'Recognised pattern': patterns.length ? rules.sequence : 0,
  }
  return {
    start,
    end,
    at: combination?.overlap ? combination.at : tells.at(-1)!.at,
    tells,
    patterns,
    bonuses,
    total: Object.values(bonuses).reduce((a, b) => a + b, 0),
  }
}

function lowerBound(frames: Frame[], t: number) {
  let lo = 0,
    hi = frames.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (frames[mid][0] < t) lo = mid + 1
    else hi = mid
  }
  return lo
}

// A pre-analysed recording has complete detection intervals. Ramp into the
// common interval, or into the final marker for a sequence, then decay.
// Only the strongest contribution survives when windows share an event.
export function scoreRisk(
  frames: Frame[],
  behaviour: Pick<Behaviour, 'runs' | 'readings'>,
  tells: Tell[],
  seconds: WindowSeconds,
): Risk {
  const { runs, readings } = behaviour
  const scores = new Int16Array(frames.length)
  const drivers: Risk['drivers'] = Array(frames.length)
  const eligible = tells.filter((t) => t.group !== 'In sync')
  const sources = eligible.map((t) => driver([t]))
  // A wider window may absorb an earlier group. Preserve its peak even
  // when the later group ends on a different frame.
  for (const size of [0, 2, 4] as const) {
    if (size > seconds) break
    for (const combo of combinations(eligible, frames, runs, size)) sources.push(driver(combo.tells, combo))
  }
  for (const item of sources) {
    const centre = Math.max(0, lowerBound(frames, item.at + 0.00001) - 1)
    const run = runs[centre]
    if (!run) continue
    const peak = frames[centre][0]
    const start = Math.min(peak, item.start)
    const stop = item.end + rules.fadeSeconds
    for (let i = lowerBound(frames, start); i < frames.length && frames[i][0] < stop; i++) {
      if (runs[i] !== run) continue
      const t = frames[i][0]
      const strength =
        t < peak ? (t - start) / (peak - start) : t <= item.end ? 1 : (stop - t) / rules.fadeSeconds
      const points = Math.round(item.total * strength)
      if (points > scores[i]) {
        scores[i] = points
        drivers[i] = item
      }
    }
  }
  for (let i = 0; i < frames.length; i++) {
    scores[i] = runs[i] ? Math.min(100, scores[i] + (readings[i]?.count ?? 0) * rules.shift) : -1
  }
  // Prefer the tell marker on a flat maximum. Keep a single stop for
  // neighbouring peaks within five seconds in the same shot.
  const candidates: number[] = []
  for (let i = 0; i < frames.length;) {
    let end = i + 1
    while (end < frames.length && runs[end] === runs[i] && scores[end] === scores[i]) end++
    if (
      scores[i] > 0 &&
      (runs[i - 1] !== runs[i] || scores[i - 1] < scores[i]) &&
      (runs[end] !== runs[i] || scores[end] < scores[i])
    ) {
      const driver = drivers[i]
      const marker = driver ? lowerBound(frames, driver.at + 0.00001) - 1 : i
      candidates.push(marker >= i && marker < end && drivers[marker] === driver ? marker : i)
    }
    i = end
  }
  const peaks: number[] = []
  const kept = new Map<number, number[]>()
  for (const i of candidates.sort((a, b) => scores[b] - scores[a] || a - b)) {
    const neighbours = kept.get(runs[i]) ?? []
    if (neighbours.some((v) => Math.abs(v - frames[i][0]) < 5)) continue
    neighbours.push(frames[i][0])
    kept.set(runs[i], neighbours)
    peaks.push(i)
  }
  return { runs, scores, drivers, peaks, seconds }
}

export function breakdown(risk: Risk, index: number, shifts: number): Record<string, number> {
  const source = risk.drivers[index]
  const score = risk.scores[index]
  if (score < 0) return {}
  const movement = shifts * rules.shift
  const adjustment = score - (source?.total ?? 0) - movement
  return { ...source?.bonuses, 'Signal shifts': movement, 'Timing and score cap': adjustment }
}
