import type { Frame } from './model'

export function atTime(frames: Frame[], time: number) {
  let first = 0,
    last = frames.length
  while (first + 1 < last) {
    const mid = (first + last) >> 1
    if (frames[mid][0] <= time + 0.00001) first = mid
    else last = mid
  }
  return first
}

export function timecode(time: number, decimals = false) {
  const seconds = Math.max(0, time)
  const hh = Math.floor(seconds / 3600)
  const mm = Math.floor(seconds / 60) % 60
  const ss = Math.floor(seconds) % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return (
    (hh ? hh + ':' : '') +
    pad(mm) +
    ':' +
    pad(ss) +
    (decimals ? '.' + pad(Math.floor(seconds * 100 + 0.000001) % 100) : '')
  )
}
