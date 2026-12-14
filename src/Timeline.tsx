import { useEffect, useRef, useState, memo } from 'react'
import { timecode, tracks, type Analysis } from './model'
import { Minus, Plus } from 'lucide-react'

import { findings } from './Review'

interface TimelineProps {
  checking: boolean
  data: Analysis
  time: number
  seek: (time: number) => void
}

const Wave = memo(function Wave({ samples, from, to }: { samples: number[]; from: number; to: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const buffer = document.createElement('canvas')
    const ctx = buffer.getContext('2d')!
    function draw() {
      const { width: w, height: h } = canvas.getBoundingClientRect()
      const dpr = window.devicePixelRatio || 1
      buffer.width = w * dpr
      buffer.height = h * dpr
      ctx.scale(dpr, dpr)
      const bars = Math.max(1, Math.floor(w / 3))
      const step = ((to - from) * samples.length) / bars
      const level = Array.from({ length: bars }, (_, i) => {
        const index = from * samples.length + i * step
        let sum = 0
        for (let j = 0; j < step; j++) sum += samples[Math.floor(index + j)] || 0
        return step ? sum / Math.ceil(step) : 0
      })
      const sorted = [...level].sort((a, b) => a - b)
      const min = sorted[Math.floor(bars * 0.02)] * 0.9
      const span = Math.max(1, sorted[Math.floor(bars * 0.98)] - min)
      level.forEach((v, i) => {
        const size = Math.min(h, Math.max(2, (h * (v - min)) / span))
        ctx.fillRect((i * w) / bars, (h - size) / 2, 1.85, size)
      })
      if (canvas.parentElement) canvas.parentElement.style.maskImage = 'url(' + buffer.toDataURL() + ')'
    }
    const observer = new ResizeObserver(draw)
    observer.observe(canvas)
    draw()
    return () => observer.disconnect()
  }, [samples, from, to])
  return <canvas ref={ref} />
})

export function Timeline({ data, time, seek, checking }: TimelineProps) {
  const { signals, report } = data
  const [zoom, setZoom] = useState(1)
  const [offset, setOffset] = useState(0)
  const [over, setOver] = useState<number | null>(null)
  const [mobile, setMobile] = useState(window.innerWidth < 720)
  useEffect(() => {
    const handler = () => setMobile(window.innerWidth < 720)
    window.addEventListener('resize', handler)
    return () => window.removeEventListener('resize', handler)
  }, [])
  const length = report.duration / zoom
  const from = Math.min(report.duration - length, Math.max(0, offset))
  const changeZoom = (factor: number) => {
    setZoom(factor)
    setOffset(Math.max(0, time - report.duration / factor / 2))
  }
  useEffect(() => {
    if (time < from || time > from + length) setOffset(Math.max(0, time - length / 2))
  }, [time, from, length])
  const fraction = (t: number) => Math.max(0, Math.min(1, (t - from) / length))
  const x = fraction(time) * 100 + '%'
  const ticks = mobile ? 4 : 10
  const markers = checking
    ? report.checks.map((c) => ({
        start: c.start,
        title: findings[c.finding].label,
        colour: findings[c.finding].colour,
      }))
    : report.moments.map((m) => ({
        start: m.start,
        title: tracks[m.metric].title,
        colour: tracks[m.metric].colour,
      }))
  return (
    <section className="timeline" aria-label="Video timeline">
      <div
        className="wave-area"
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect()
          setOver(Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)))
        }}
        onPointerLeave={() => setOver(null)}
      >
        <div className="chart">
          <div className="wave">
            <Wave
              samples={signals.wave}
              from={from / report.duration}
              to={(from + length) / report.duration}
            />
            <div
              className="wave-ink"
              style={{
                background: 'linear-gradient(to right, var(--accent) ' + x + ', #64737e ' + x + ')',
              }}
            />
          </div>
          {markers
            .filter((m) => m.start >= from && m.start <= from + length)
            .map((m, i) => (
              <button
                key={i}
                onClick={() => seek(m.start)}
                style={{ left: fraction(m.start) * 100 + '%', color: m.colour }}
                title={timecode(m.start) + ' · ' + m.title}
                aria-label={m.title + ' at ' + timecode(m.start)}
                className="mark"
              />
            ))}
          <div className="playhead" style={{ left: x }} />
          <input
            type="range"
            aria-label="Seek video"
            value={time}
            min={from}
            max={from + length}
            step="any"
            aria-valuetext={timecode(time, true)}
            onChange={(e) => seek(Number(e.target.value))}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                e.preventDefault()
                seek(time + (e.key === 'ArrowRight' ? 1 : -1))
              }
            }}
          />
          {over != null && (
            <span className="peek" style={{ left: Math.max(4, Math.min(96, over * 100)) + '%' }}>
              {timecode(from + over * length, true)}
            </span>
          )}
        </div>
        <div className="ruler" aria-hidden="true">
          {Array.from({ length: ticks + 1 }, (_, i) => (
            <span key={i}>{timecode(from + (length * i) / ticks)}</span>
          ))}
        </div>
      </div>
      <div className="zoom">
        <button
          aria-label="Zoom in"
          disabled={zoom >= 16 || length < 4}
          onClick={() => changeZoom(zoom * 2)}
        >
          <Plus size={15} />
        </button>
        <button aria-label="Zoom out" disabled={zoom === 1} onClick={() => changeZoom(zoom / 2)}>
          <Minus size={15} />
        </button>
      </div>
    </section>
  )
}
