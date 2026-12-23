import type { Frame, Metric, Segment } from './model'

export type SpeakerTurn = { start: number; end: number; speaker?: string }
export type Focus = { examples: number[]; ranges: [number, number][] }
export type Shift = {
  metric: Metric
  baseline: number
  limit: number
  value: number
  time: number
  shifted: boolean
}
export type Reading = {
  speaker?: string
  since: number
  time: number
  signals: Shift[]
  count: number | null
}
export type Cluster = { start: number; peak: number; end: number; reading: Reading }
export type Behaviour = {
  // Set when a chosen stretch replaced the rolling reference.
  baseline: { start: number; end: number } | null
  runs: Int32Array
  readings: (Reading | null)[]
  clusters: Cluster[]
  labelled: boolean
}

export function parseTimes(value: string, duration = Infinity) {
  if (!value.trim()) throw new Error('Add a timestamp where the person is visible.')
  const times = value
    .trim()
    .split(/[\s,;]+/)
    .filter(Boolean)
    .map((input) => {
      if (!/^(?:\d+:){0,2}\d+(?:\.\d+)?$/.test(input)) throw new Error('Use seconds, mm:ss or h:mm:ss.')
      const parts = input.split(':').map(Number)
      if (parts.slice(1).some((n) => n >= 60))
        throw new Error('Check the minutes and seconds in ' + input + '.')
      const seconds = parts.reduce((t, n) => 60 * t + n, 0)
      if (!Number.isFinite(seconds) || seconds >= duration)
        throw new Error(input + ' is outside the video.')
      return seconds
    })
  if (!times.length) throw new Error('Add a timestamp where the person is visible.')
  return [...new Set(times)]
}

// Intervals use inclusive first and exclusive last frame indices throughout the app.
export function focusMask(size: number, focus: Focus | null) {
  const mask = new Uint8Array(size)
  if (focus) for (const [start, end] of focus.ranges) mask.fill(1, start, end)
  else mask.fill(1)
  return mask
}

function median(numbers: number[]) {
  numbers.sort((a, b) => a - b)
  const mid = numbers.length >> 1
  return numbers.length % 2 ? numbers[mid] : (numbers[mid - 1] + numbers[mid]) / 2
}

const metrics: Metric[] = ['pitch', 'eyes', 'head', 'body']
const floors = [20, 4, 7, 8]
const bin = 0.2
const windowSeconds = 2
const historySeconds = 20
const minHistory = 2
type Bin = { time: number; values: (number | null)[] }

function compare(bins: Bin[], allowPitch: boolean, chosen?: Bin[]): Shift[] {
  const now = bins.at(-1)!.time
  const recent = bins.filter((b) => b.time > now - windowSeconds + 1e-5)
  const prior = chosen ?? bins.slice(0, bins.length - recent.length)
  if (prior.length * bin < minHistory) return []
  const signals: Shift[] = []
  for (let i = allowPitch ? 0 : 1; i < metrics.length; i++) {
    const values = prior.map((b) => b.values[i]).filter((v): v is number => v != null)
    if (values.length < (i === 0 ? 5 : 8)) continue
    const baseline = median(values)
    const mad = median(values.map((v) => Math.abs(v - baseline)))
    // Repeated values can give a zero MAD even for a wide two-mode distribution.
    // The median calculation above leaves the samples in sorted order.
    const iqr =
      values[Math.floor((values.length - 1) * 0.75)] - values[Math.floor((values.length - 1) * 0.25)]
    const limit = Math.max(floors[i], i === 0 ? baseline * 0.18 : 0, 3 * 1.4826 * mad, 1.5 * iqr)
    let peak: Shift | undefined
    let previous = 0
    for (const b of recent) {
      const value = b.values[i]
      if (value === null) {
        previous = 0
        continue
      }
      const difference = value - baseline
      const direction = Math.abs(difference) > limit ? Math.sign(difference) : 0
      // Two consecutive windows on the same side of the range reject isolated spikes.
      const shifted = direction !== 0 && direction === previous
      if (
        !peak ||
        (shifted && !peak.shifted) ||
        (shifted === peak.shifted && Math.abs(difference) > Math.abs(peak.value - baseline))
      ) {
        peak = { metric: metrics[i], baseline, limit, value, time: b.time, shifted }
      }
      previous = direction
    }
    if (peak) signals.push(peak)
  }
  return signals
}

function speakerTrack(frames: Frame[], turns: SpeakerTurn[]) {
  const speakers = new Array<string | undefined>(frames.length)
  let cursor = 0
  const intervals = turns
    .filter((t) => t.speaker && t.end > t.start)
    .map((t) => ({ ...t }))
    .sort((a, b) => a.start - b.start)
  // Bridge brief speech pauses. Overlapping speakers are deliberately left unassigned.
  for (let i = 1; i < intervals.length; i++) {
    const prev = intervals[i - 1],
      next = intervals[i]
    if (prev.speaker === next.speaker && next.start - prev.end <= 1.25)
      prev.end = Math.max(prev.end, next.start)
  }
  for (let i = 0; i < frames.length; i++) {
    const time = frames[i][0]
    while (cursor < intervals.length && intervals[cursor].end <= time) cursor++
    for (let j = cursor; j < intervals.length && intervals[j].start <= time; j++) {
      if (intervals[j].end <= time) continue
      if (speakers[i] && speakers[i] !== intervals[j].speaker) {
        speakers[i] = undefined
        break
      }
      speakers[i] = intervals[j].speaker
    }
  }
  return { speakers, labelled: intervals.length > 0 }
}

function binned(frames: Frame[], mask: Uint8Array, range: { start: number; end: number }) {
  const bins: Bin[] = []
  let rows: Frame[] = []
  const flush = () => {
    if (rows.length >= 2)
      bins.push({
        time: rows[0][0],
        values: metrics.map((_, col) => {
          const valid = rows.map((row) => row[col + 1]).filter((v): v is number => v != null)
          return valid.length >= Math.max(2, rows.length / 2) ? median(valid) : null
        }),
      })
    rows = []
  }
  for (let i = 0; i < frames.length && frames[i][0] <= range.end; i++) {
    const f = frames[i]
    if (f[0] < range.start) continue
    if (rows.length && (f[5] || f[0] - rows[0][0] >= bin - 1e-6)) flush()
    if (mask[i] && f[3] != null) rows.push(f)
  }
  flush()
  return bins
}

const jawColumn = 14
function speaking(frames: Frame[], index: number, time: number) {
  let low = Infinity,
    high = -Infinity
  for (let i = index; i >= 0 && frames[i][0] > time - windowSeconds; i--) {
    const jaw = frames[i][jawColumn]
    if (jaw == null) continue
    low = Math.min(low, jaw)
    high = Math.max(high, jaw)
  }
  return high - low > 0.035
}

export function analyseBehaviour(
  frames: Frame[],
  turns: SpeakerTurn[],
  mask: Uint8Array,
  landmarks?: Uint16Array,
  points: number[] = [],
  baseline: { start: number; end: number } | null = null,
): Behaviour {
  const { speakers, labelled } = speakerTrack(frames, turns)
  // A chosen baseline stays fixed across cuts and speaker turns.
  const chosen = baseline ? binned(frames, mask, baseline) : undefined
  const readings: (Reading | null)[] = Array(frames.length).fill(null)
  const clusters: Cluster[] = []
  const runs = new Int32Array(frames.length)
  let run = 0
  const left = points.indexOf(234),
    right = points.indexOf(454)
  let history: Bin[] = []
  let active: Cluster | undefined
  let reading: Reading | null = null
  let previousFace: { x: number; y: number; size: number } | undefined
  let first = 0,
    since = 0,
    lastVisible = -Infinity
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i],
      t = f[0],
      speaker = speakers[i]
    const trackedFace = f[3] != null && !!mask[i]
    const visible = trackedFace && (!labelled || !!speaker)
    const reset = !!f[5] || !mask[i] || t - lastVisible > 0.35 || speaker !== speakers[i - 1]
    let split = !!f[5] || !runs[i - 1] || (i > 0 && t - frames[i - 1][0] > 0.16)
    if (trackedFace && landmarks && left >= 0 && right >= 0) {
      const a = (i * points.length + left) * 2,
        b = (i * points.length + right) * 2
      const x = (landmarks[a] + landmarks[b]) / 2,
        y = (landmarks[a + 1] + landmarks[b + 1]) / 2
      const size = Math.hypot(landmarks[a] - landmarks[b], landmarks[a + 1] - landmarks[b + 1])
      if (previousFace) {
        const scale = Math.max(size, previousFace.size)
        if (
          Math.hypot(x - previousFace.x, y - previousFace.y) > 0.48 * scale ||
          Math.abs(size - previousFace.size) > 0.4 * scale
        )
          split = true
      }
      previousFace = { x, y, size }
    }
    if (trackedFace) {
      if (split) run++
      runs[i] = run
    } else previousFace = undefined
    if (reset || split) {
      if (active) active.end = t
      history = []
      active = undefined
      reading = null
      first = i
      since = t
    }
    if (!visible) {
      reading = null
      if (active) active.end = t
      active = undefined
      continue
    }
    lastVisible = t
    if (t - frames[first][0] >= bin - 1e-6) {
      const rows = frames.slice(first, i)
      const tracked = rows.filter((row) => row[3] != null)
      const values = metrics.map((_, col) => {
        const valid = tracked.map((row) => row[col + 1]).filter((v): v is number => v != null)
        return valid.length >= Math.max(2, rows.length / 2) ? median(valid) : null
      })
      history.push({ time: t, values })
      while (history[0].time <= t - windowSeconds - historySeconds) history.shift()
      first = i
      // Labels say when a voice changes. Without them, a fixed baseline can
      // still use pitch while the jaw on screen is moving.
      const signals = compare(history, chosen ? speaking(frames, i, t) : labelled, chosen)
      const count = signals.length >= 2 ? signals.filter((s) => s.shifted).length : null
      reading = {
        speaker,
        since: baseline?.start ?? Math.max(since, t - windowSeconds - historySeconds),
        time: t,
        signals,
        count,
      }
      if (count != null && count >= 2) {
        if (!active) {
          active = { start: t, peak: t, end: t, reading }
          clusters.push(active)
        } else if (count > (active.reading.count ?? 0)) {
          active.peak = t
          active.reading = reading
        }
        active.end = t
      } else if (active) {
        active.end = t
        active = undefined
      }
    }
    readings[i] = reading
  }
  if (active) active.end = frames.at(-1)![0]
  return { baseline, readings, clusters, labelled, runs }
}

export function excerpt(segments: Segment[], time: number) {
  return segments.find((s) => s.start <= time && time < s.end)?.text ?? ''
}
