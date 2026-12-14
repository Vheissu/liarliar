import type { Eyes, EyeTrack } from './eyes'
import type { Frame } from './model'
import type { Tell } from './tells'

type Sample = Eyes & { time: number; yaw: number; pitch: number }
type Mark = (event: Tell) => void
const abs = Math.abs
const horizontal = 9,
  vertical = 5

function middle(values: number[]) {
  values.sort((a, b) => a - b)
  return (values[values.length >> 1] + values[(values.length - 1) >> 1]) / 2
}

function centre(rows: Sample[]) {
  const value = (key: keyof Sample) => middle(rows.map((r) => r[key]))
  return {
    x: value('x'),
    y: value('y'),
    dx: value('dx'),
    dy: value('dy'),
    yaw: value('yaw'),
    pitch: value('pitch'),
  }
}

function spread(rows: Sample[], key: keyof Sample) {
  const values = rows.map((r) => r[key]).sort((a, b) => a - b)
  const edge = Math.floor(0.1 * values.length)
  return values[values.length - 1 - edge] - values[edge]
}

function still(rows: Sample[]) {
  return spread(rows, 'x') <= 5 && spread(rows, 'y') <= 3
}

// Only compare uninterrupted observations. Each eye has its own resting
// position. A shift must be present in the same direction in both eyes.
function changes(rows: Sample[], mark: Mark) {
  let next = 0
  for (let i = 5; i < rows.length; i++) {
    const at = rows[i].time
    if (at < next || at - rows[0].time < 0.62) continue
    next = at + 0.055
    let first = i,
      last = i
    while (first > 0 && rows[first - 1].time >= at - 0.62) first--
    while (last + 1 < rows.length && rows[last + 1].time <= at + 0.23) last++
    if (last - i < 2 || rows[last].time - at < 0.15) continue
    const prior = rows.slice(first, i).filter((row) => row.time <= at - 0.08)
    if (prior.length < 3 || !still(prior)) continue
    const before = centre(prior)
    const headMoved = (r: Sample) => abs(r.yaw - before.yaw) > 5 || abs(r.pitch - before.pitch) > 5
    if (rows.slice(first, last + 1).some(headMoved)) continue
    const after = centre(rows.slice(i, last + 1))
    const side = abs(after.x - before.x) / horizontal >= abs(after.y - before.y) / vertical
    const delta = side ? after.x - before.x : after.y - before.y
    const limit = side ? horizontal : vertical
    if (abs(delta) < limit) continue
    // Mean change minus half the change in inter-eye separation gives
    // the smaller of the two individual displacements along the chosen axis.
    const weaker = (r: Eyes) =>
      side
        ? (r.x - before.x) * Math.sign(delta) - abs(r.dx - before.dx) / 2
        : (r.y - before.y) * Math.sign(delta) - abs(r.dy - before.dy) / 2
    if (weaker(after) < limit * 0.55) continue
    let start = i
    while (start <= last && weaker(rows[start]) < limit * 0.5) start++
    if (start > last) continue
    const onset = rows[start].time
    let back = -1,
      held = start,
      returning = -1
    for (let k = start; k < rows.length; k++) {
      const r = rows[k]
      if (r.time - onset > 6 || headMoved(r)) break
      if (abs(r.x - before.x) < 3.5 && abs(r.y - before.y) < 2.5) {
        if (returning < 0) returning = k
        if (r.time - rows[returning].time >= 0.08) {
          back = k
          break
        }
      } else returning = -1
      if (weaker(r) >= limit * 0.42 && r.time - rows[held].time <= 0.16) held = k
      if (r.time - rows[held].time > 0.35) break
    }
    const sustained = rows[held].time - onset >= 1.5
    if (!sustained && (back < 0 || rows[held].time - onset < 0.15)) continue
    const end = rows[back < 0 ? held : back].time
    // The detection window can start before the eyes move. Measure the
    // displacement from the first 200 ms of the shift itself.
    let sampleEnd = start
    while (sampleEnd < held && rows[sampleEnd + 1].time - onset <= 0.2) sampleEnd++
    const shifted = centre(rows.slice(start, sampleEnd + 1))
    const x = shifted.x - before.x,
      y = shifted.y - before.y
    if (weaker(shifted) < 0.55 * limit) continue
    // Include a second component only if both eyes moved along it too.
    const across = x < 0 ? 'left' : 'right'
    const along = y < 0 ? 'up' : 'down'
    const diagonal =
      abs(x) - abs(shifted.dx - before.dx) / 2 >= 0.55 * horizontal &&
      abs(y) - abs(shifted.dy - before.dy) / 2 >= 0.55 * vertical
    const direction = diagonal ? along + ' and ' + across : side ? across : along
    const distance = diagonal ? Math.hypot(x, y) : abs(side ? x : y)
    const duration = ((back < 0 ? end : rows[returning].time) - onset).toFixed(1)
    mark({
      kind: sustained ? 'away' : 'gaze',
      group: 'Eyes',
      title: sustained
        ? 'Sustained shift ' + direction
        : 'Glance ' + direction + (diagonal ? '' : ' and back'),
      detail:
        'Both irises moved ' +
        direction +
        ' by an average of ' +
        Math.round(distance) +
        '% of eye width' +
        (back < 0
          ? ' and stayed shifted for at least ' + duration + ' s.'
          : ' and returned after ' + duration + ' s.') +
        ' The head stayed steady.',
      start: prior[Math.floor(prior.length / 2)].time,
      at: rows[Math.floor((start + sampleEnd) / 2)].time,
      end,
      gaze: {
        direction,
        onset,
        returned: back >= 0,
        x: Math.round(x * 10) / 10,
        y: Math.round(y * 10) / 10,
      },
    })
    next = end + 0.25
  }
}

function holds(rows: Sample[], mark: Mark) {
  let next = 0
  for (let i = 0; i < rows.length; i++) {
    const t = rows[i].time
    if (t < next || t - rows[0].time < 1.5) continue
    if (rows.at(-1)!.time - t < 3) break
    next = t + 0.2
    let a = i,
      b = i
    while (a > 0 && rows[a - 1].time >= t - 1.5) a--
    const prior = rows.slice(a, i)
    if (spread(prior, 'x') < 10 && spread(prior, 'y') < 6) continue
    while (b < rows.length - 1 && rows[b].time < t + 3) b++
    const gaze = rows.slice(i, b + 1)
    if (!still(gaze) || spread(gaze, 'yaw') > 5 || spread(gaze, 'pitch') > 5) continue
    const ref = centre(gaze)
    if (
      gaze.some(
        (r) =>
          abs(r.x - ref.x) > 5 ||
          abs(r.y - ref.y) > 3 ||
          abs(r.yaw - ref.yaw) > 5 ||
          abs(r.pitch - ref.pitch) > 5,
      )
    )
      continue
    mark({
      kind: 'steady',
      group: 'Eyes',
      title: 'Gaze holds steady',
      start: t,
      at: rows[Math.floor((i + b) / 2)].time,
      end: rows[b].time,
      detail:
        'After moving around, the eyes held the same position for three seconds with little head movement.',
    })
    next = rows[b].time
  }
}

export function gazeTells(frames: Frame[], eyes: EyeTrack | undefined, offset: number, mark: Mark) {
  let run: Sample[] = []
  function flush() {
    if (run.length && run.at(-1)!.time - run[0].time > 0.8) {
      // A single long shift can also look like a hold at its new position.
      const shifts: Tell[] = []
      changes(run, (tell) => {
        shifts.push(tell)
        mark(tell)
      })
      holds(run, (hold) => {
        if (!shifts.some((t) => t.end >= hold.start && t.start <= hold.end)) mark(hold)
      })
    }
    run = []
  }
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i]
    const e = eyes ? eyes[offset + i] : f[2] != null ? { x: f[2], y: 0, dx: 0, dy: 0 } : null
    if (
      !e ||
      f[2] == null ||
      f[3] == null ||
      abs(f[3]) > 45 ||
      (f[12] ?? 0) >= 0.35 ||
      (f.length > 11 && f[11] == null)
    ) {
      flush()
      continue
    }
    run.push({ ...e, time: f[0], yaw: f[3], pitch: f[11] ?? 0 })
  }
  flush()
}
