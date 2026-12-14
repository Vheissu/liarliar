import { useState } from 'react'
import type { Reading, Shift } from './behaviour'
import { AudioLines, ChevronDown, Check } from 'lucide-react'
import { atTime, formatValue, metrics, tracks, type Frame, type Metric } from './model'

type TraceProps = {
  shift?: Shift
  frames: Frame[]
  metric: Metric
  start: number
  length: number
  current: number
}
function Trace({ frames, metric, start, length, current, shift }: TraceProps) {
  const spec = tracks[metric]
  const { col, colour } = spec
  const first = atTime(frames, start)
  const last = Math.min(frames.length, atTime(frames, start + length) + 2)
  const slice = frames.slice(first, last)
  const numbers = slice.map((row) => row[col]).filter((n): n is number => n != null)
  const measured = frames[current][col]
  const max = Math.max(...numbers)
  const min = Math.min(...numbers)
  const centre = numbers.length ? (min + max) / 2 : 0
  const range = Math.max(spec.floor, max - min)
  const x = (time: number) => ((time - start) * 400) / length
  const y = (value: number) => 30 - ((value - centre) * 48) / range
  const playhead = x(frames[current][0])
  let pen = false,
    path = ''
  for (const row of slice) {
    const value = row[col]
    if (value === null) {
      pen = false
      continue
    }
    path += (pen && !row[5] ? 'L' : 'M') + x(row[0]).toFixed(1) + ' ' + y(value).toFixed(1)
    pen = true
  }
  return (
    <div className="trace" style={{ color: colour }}>
      <div className="signal-label">
        <spec.icon size={17} strokeWidth={1.8} />
        <span>{spec.title}</span>
        {shift?.shifted && <i className="shift-flag" title="Sustained shift in the last two seconds" />}
        <output>
          {formatValue(metric, measured)}
          {measured != null && <span>{spec.unit}</span>}
        </output>
      </div>
      <div className="paper">
        <svg viewBox="0 0 400 60" preserveAspectRatio="none" aria-hidden="true">
          {shift && (
            <line
              x1={0}
              x2={400}
              y1={y(shift.baseline)}
              y2={y(shift.baseline)}
              stroke="currentColor"
              opacity=".46"
              strokeDasharray="5 6"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
            />
          )}
          <path
            d={path}
            stroke="currentColor"
            strokeWidth="1.6"
            fill="none"
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {!numbers.length && <span className="no-track">No reading</span>}
        <span className="needle" style={{ left: playhead / 4 + '%' }}>
          {measured != null && <i style={{ top: y(measured) / 0.6 + '%' }} />}
        </span>
      </div>
    </div>
  )
}

export function Monitor({
  reading,
  frames,
  current,
  seek,
}: {
  reading: Reading | null
  frames: Frame[]
  current: number
  seek: (time: number) => void
}) {
  const [windowSize, setWindow] = useState(12)
  const [menu, setMenu] = useState(false)
  const duration = frames.at(-1)![0]
  const length = Math.max(0.05, Math.min(duration, windowSize))
  const start = Math.max(0, Math.min(duration - length, frames[current][0] - length * 0.82))
  return (
    <section className="monitor" aria-label="Signal monitor">
      <div className="monitor-head">
        <AudioLines size={20} className="mint" />
        <h2>Signal monitor</h2>
        <div
          className="popup-anchor"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setMenu(false)
          }}
        >
          <button
            className="interval"
            aria-label="Graph time window"
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            {windowSize}s <ChevronDown size={14} />
          </button>
          {menu && (
            <div className="popup">
              {[5, 12, 30, 60].map((n) => (
                <button
                  key={n}
                  onClick={() => {
                    setWindow(n)
                    setMenu(false)
                  }}
                >
                  {n} seconds {windowSize === n && <Check size={16} />}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      <div
        className="tracks"
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          seek(start + ((e.clientX - box.left) / box.width) * length)
        }}
      >
        {metrics.map((metric) => (
          <Trace
            key={metric}
            {...{ metric, frames, start, length, current }}
            shift={reading?.signals.find((s) => s.metric === metric)}
          />
        ))}
      </div>
    </section>
  )
}
