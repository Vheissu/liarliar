import type { Analysis, Frame } from './model'
import type { Tell } from './tells'

type Geometry = Pick<Analysis, 'landmarks' | 'signals' | 'report'>
// Outer eye corners, inner corners, paired brows, nose and lip corners.
const ids = [33, 263, 133, 362, 105, 107, 334, 336, 1, 61, 291]
export function expressionReader({ report, signals, landmarks }: Geometry) {
  const slots = ids.map((id) => signals.points.indexOf(id) * 2)
  if (slots.includes(-2)) return
  const scale = Math.min(1, 768 / Math.max(report.width, report.height))
  return (index: number) => {
    const f = signals.frames[index]
    if (f[3] == null || f[11] == null || Math.abs(f[3]) > 34 || Math.abs(f[11]) > 25) return null
    const base = index * signals.points.length * 2
    const xs = slots.map((i) => (landmarks[base + i] * report.width) / 10000)
    const ys = slots.map((i) => (landmarks[base + i + 1] * report.height) / 10000)
    if (xs.some((x) => !(x > 0 && x < report.width)) || ys.some((y) => !(y > 0 && y < report.height)))
      return null
    const dx = xs[1] - xs[0],
      dy = ys[1] - ys[0]
    const span = Math.hypot(dx, dy)
    if (span * scale < 32 || dx <= 0) return null
    // The outer eye corners define a local coordinate system, so rolling
    // the head cannot raise one brow or lift a corner of the mouth.
    const unit = 100 / (span * span)
    const x = (i: number, j: number) => ((xs[i] - xs[j]) * dx + (ys[i] - ys[j]) * dy) * unit
    const y = (i: number, j: number) => ((ys[i] - ys[j]) * dx - (xs[i] - xs[j]) * dy) * unit
    return {
      t: f[0],
      yaw: f[3],
      pitch: f[11],
      roll: (Math.atan2(dy, dx) * 180) / Math.PI,
      span,
      nose: ys[8],
      left: (y(0, 4) + y(2, 5)) / 2,
      right: (y(1, 6) + y(3, 7)) / 2,
      gap: x(7, 5),
      lipL: y(8, 9),
      lipR: y(8, 10),
      width: x(10, 9),
      blink: f[12] ?? NaN,
      jaw: f[14] ?? NaN,
      shoulderL: f[8] ?? NaN,
      shoulderR: f[9] ?? NaN,
      speed: f[4] ?? NaN,
    }
  }
}
type Reader = NonNullable<ReturnType<typeof expressionReader>>
type Sample = NonNullable<ReturnType<Reader>>
type Key = keyof Sample
type Mark = (tell: Tell) => void

function middle(rows: Sample[], key: Key) {
  const numbers = rows.map((r) => r[key])
  if (!numbers.every(Number.isFinite)) return NaN
  numbers.sort((a, b) => a - b)
  return (numbers[numbers.length >> 1] + numbers[(numbers.length - 1) >> 1]) / 2
}

// Look for a departure from a stable rest, then a sustained return. All
// distances use percent of outer eye span or shoulder width.
function scan(rows: Sample[], add: Mark) {
  let next = 0
  for (let i = 0; i < rows.length; i++) {
    const t = rows[i].t
    if (t < next || t - rows[0].t < 0.56) continue
    next = t + 0.065
    let a = i,
      b = i,
      c = i
    while (a > 0 && rows[a - 1].t >= t - 0.56) a--
    while (b > a && rows[b - 1].t > t - 0.09) b--
    while (c < rows.length && rows[c].t < t + 0.17) c++
    if (b - a < 4 || c - i < 3 || rows[c - 1].t - t < 0.1) continue
    const prior = rows.slice(a, b),
      now = rows.slice(i, c)
    const baseline: Partial<Sample> = {}
    const rest = (k: Key) => (baseline[k] ??= middle(prior, k))
    const change = (k: Key) => middle(now, k) - rest(k)
    const baseYaw = rest('yaw'),
      basePitch = rest('pitch'),
      scale = rest('span')
    const stable = (r: Sample) =>
      Math.abs(r.yaw - baseYaw) < 6 &&
      Math.abs(r.pitch - basePitch) < 5 &&
      Math.abs(r.span / scale - 1) < 0.09
    if (!rows.slice(a, c).every(stable)) continue
    const left = change('left'),
      right = change('right')
    const lift = Math.min(change('shoulderL'), change('shoulderR'))
    const flash = Math.min(left, right) >= 3.6
    const furrow = Math.max(left, right) <= -2.7 && change('gap') <= -1.4
    const smile =
      Math.min(change('lipL'), change('lipR')) >= 4 &&
      change('width') >= 7 &&
      middle(now, 'jaw') < 0.09 &&
      rest('jaw') < 0.1 &&
      Math.abs(change('jaw')) < 0.045
    const nose = rest('nose')
    const shoulders =
      lift >= 4.5 &&
      Math.abs(change('shoulderL') - change('shoulderR')) < 5 &&
      middle(now, 'speed') > 3 &&
      Math.abs(middle(now, 'nose') - nose) < scale * 0.09
    const angle = change('roll')
    const lean = Math.abs(angle) >= 7 && now.every((r) => (r.roll - rest('roll')) * Math.sign(angle) > 5)
    if (!(flash || furrow || smile || shoulders || lean)) continue
    const at = now[Math.floor(now.length / 2)].t
    const start = prior[Math.floor(prior.length / 2)].t
    function returned(keys: Key[], margin: number, limit: number, valid: (r: Sample) => boolean) {
      const baseline = keys.map(rest)
      const close = (r: Sample) => keys.every((key, j) => Math.abs(r[key] - baseline[j]) <= margin)
      if (prior.filter(close).length < prior.length * 0.8 || !rows.slice(a, c).every(valid)) return
      let back = 0
      for (let j = c; j < rows.length && rows[j].t - t <= limit; j++) {
        const r = rows[j]
        if (!stable(r) || !valid(r)) break
        if (!close(r)) {
          back = 0
          continue
        }
        if (!back) back = r.t
        if (r.t - back >= 0.08) return r.t
      }
    }
    if (lean) {
      const end = returned(['roll'], 2.5, 2, (r) => Math.abs(r.roll) < 40)
      if (end)
        add({
          kind: 'tilt',
          group: 'Body',
          start,
          at,
          end,
          title: 'Head tilt and return',
          detail:
            'The head tipped sideways by ' +
            Math.round(Math.abs(angle)) +
            '° and returned within ' +
            (end - t).toFixed(1) +
            ' s.',
        })
    }
    if (flash || furrow) {
      const end = returned(['left', 'right'], 1.9, flash ? 0.85 : 1.6, (r) => r.blink < 0.38)
      if (end) {
        const roll = rest('roll')
        let tilt: Sample | undefined
        if (furrow && now.every((r) => Math.abs(r.roll - roll) < 3)) {
          for (let j = c; j < rows.length && rows[j].t - at <= 1.1; j++) {
            if (!stable(rows[j])) break
            const angle = rows[j].roll - roll
            if (
              Math.abs(angle) >= 7 &&
              rows[j].t - rows[c].t >= 0.1 &&
              (rows[j - 1].roll - roll) * Math.sign(angle) >= 7
            ) {
              tilt = rows[j]
              break
            }
          }
        }
        add({
          kind: flash ? 'brow' : 'furrow',
          group: 'Face',
          start,
          at,
          end: Math.max(end, tilt?.t ?? 0),
          title: flash ? 'Eyebrow flash' : tilt ? 'Brows lower then head tilts' : 'Brows draw together',
          detail: flash
            ? 'Both brows rose and settled within ' + (end - t).toFixed(1) + ' s.'
            : 'Both brows lowered and drew closer together.' +
              (tilt
                ? ' The head then tilted ' + Math.round(Math.abs(tilt.roll - roll)) + '° to one side.'
                : ''),
        })
      }
    }
    if (smile) {
      const end = returned(['lipL', 'lipR', 'width'], 3.1, 1.65, (r) => r.jaw < 0.155)
      if (end)
        add({
          kind: 'smile',
          group: 'Face',
          start,
          at,
          end,
          title: 'Mouth corners lift',
          detail:
            'Both mouth corners lifted and spread, then settled within ' + (end - t).toFixed(1) + ' s.',
        })
    }
    if (shoulders) {
      const end = returned(
        ['shoulderL', 'shoulderR'],
        2.6,
        1.65,
        (r) => Number.isFinite(r.shoulderL + r.shoulderR) && Math.abs(r.nose - nose) < scale * 0.14,
      )
      if (end)
        add({
          kind: 'both',
          group: 'Body',
          start,
          at,
          end,
          title: 'Both shoulders rise',
          detail:
            'Both shoulders rose relative to the nose by at least ' +
            Math.floor(lift) +
            '% of shoulder width, then settled.',
        })
    }
  }
}

export function expressionTells(rows: Frame[], offset: number, read: Reader, add: Mark) {
  let run: Sample[] = []
  for (let j = 0; j <= rows.length; j++) {
    const sample = j < rows.length ? read(offset + j) : null
    if (!sample || (run.length && sample.t - run[run.length - 1].t > 0.1)) {
      if (run.length) scan(run, add)
      run = []
    }
    if (sample) run.push(sample)
  }
}
