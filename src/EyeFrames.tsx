import { useEffect, useMemo, useRef, useState } from 'react'
import { atTime, timecode, urlFor, type Analysis } from './model'
import type { Tell } from './tells'

// Read three frames from the local playback copy without moving the player.
// The outer eye corners locate the crop even when the lids are closed.
export function EyeFrames({
  tell,
  data,
  runs,
  jump,
}: {
  tell: Tell
  data: Analysis
  runs: Int32Array
  jump: (time: number) => void
}) {
  const {
    report,
    signals: { frames, points },
    landmarks,
  } = data
  const container = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading')
  const indices = useMemo(() => {
    const a = atTime(frames, tell.start)
    const b = atTime(frames, tell.end)
    const mid = atTime(frames, tell.at)
    if (tell.kind === 'closure') {
      const before = atTime(frames, tell.start - 0.16)
      const after = atTime(frames, tell.end + 0.12)
      return [runs[before] === runs[mid] ? before : a, mid, runs[after] === runs[mid] ? after : b]
    }
    return [a, mid, b]
  }, [tell, frames, runs])

  useEffect(() => {
    const strip = container.current
    if (!strip || !points.includes(33) || !points.includes(263)) {
      setStatus('unavailable')
      return
    }
    const canvases = strip.querySelectorAll('canvas')
    const source = document.createElement('video')
    source.muted = true
    source.playsInline = true
    source.preload = 'metadata'
    let n = 0
    function seek() {
      const index = indices[n]
      // Seek inside the frame, including when the video has irregular timestamps.
      const start = frames[index][0]
      source.currentTime = (start + (frames[index + 1]?.[0] ?? start + 0.001)) / 2
    }
    function draw() {
      if (n >= indices.length) return
      const index = indices[n]
      const canvas = canvases[n]
      const ctx = canvas.getContext('2d')
      const w = source.videoWidth,
        h = source.videoHeight
      const pos = (id: number) => {
        const point = points.indexOf(id)
        const at = (index * points.length + point) * 2
        return { x: (landmarks[at] * w) / 10000, y: (landmarks[at + 1] * h) / 10000 }
      }
      const a = pos(33),
        b = pos(263)
      const width = Math.min(
        w,
        h * 2.25,
        Math.max(1.46 * Math.hypot(b.x - a.x, b.y - a.y), 3.3 * Math.abs(b.y - a.y)),
      )
      if (!ctx || !a.x || !b.x || width < 20) {
        setStatus('unavailable')
        return
      }
      const height = width / 2.25
      const x = Math.max(0, Math.min(w - width, (a.x + b.x - width) / 2))
      const y = Math.max(0, Math.min(h - height, (a.y + b.y - height) / 2))
      ctx.drawImage(source, x, y, width, height, 0, 0, canvas.width, canvas.height)
      if (++n === indices.length) setStatus('ready')
      else seek()
    }
    source.onloadedmetadata = seek
    source.onseeked = draw
    source.onerror = () => setStatus('unavailable')
    source.src = urlFor(report.id, 'video.mp4')
    return () => {
      source.onloadedmetadata = source.onseeked = source.onerror = null
      source.removeAttribute('src')
      source.load()
    }
  }, [report, indices, frames, landmarks, points])

  if (status === 'unavailable') return null
  return (
    <div ref={container} className="eye-frames" aria-label="Eye close-ups" aria-busy={status === 'loading'}>
      {indices.map((index, k) => {
        const time = frames[index][0]
        return (
          <button
            key={k}
            onClick={() => jump(time + 0.0001)}
            aria-label={'View frame at ' + timecode(time, true)}
          >
            <canvas width={360} height={160} aria-hidden="true" />
            <span className="number">{timecode(time, true)}</span>
          </button>
        )
      })}
    </div>
  )
}
