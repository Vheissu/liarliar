import { memo, useMemo, useState, useRef, useEffect } from 'react'
import { Info, Play, RotateCcw, ChevronRight } from 'lucide-react'
import type { Tell } from './tells'
import { Dialog } from './Dialogs'
import { timecode, type Frame } from './model'
import { patterns, type WindowSeconds } from './combinations'
import { breakdown, type Moment, type Risk } from './risk'
import './risk.css'

const colour = (n: number) => (n < 0 ? '#acbbc5' : n >= 70 ? '#ff8574' : n >= 35 ? '#ffc06b' : '#76f4bf')
const scoreText = (value: number) => (value < 0 ? '–' : String(value))
type Base = { risk: Risk; frames: Frame[]; current: number; explain: () => void }
type Replay = (moment: Moment) => void

function clip(risk: Risk, frames: Frame[], index: number): Moment {
  const at = frames[index][0],
    items = risk.drivers[index]?.tells ?? []
  return {
    at,
    start: Math.min(at, ...items.map((t) => t.start)),
    end: Math.max(at, ...items.map((t) => t.end)),
  }
}

export function RiskMeter({ value, explain }: { value: number; explain: () => void }) {
  return (
    <button
      className="risk-meter"
      aria-label="Lie risk score"
      onClick={explain}
      title="How the game score works"
    >
      <span>
        Lie risk <Info size={12} />
      </span>
      <strong style={{ color: colour(value) }}>
        {scoreText(value)}
        <small> / 100</small>
      </strong>
      <span className="risk-level" aria-hidden="true">
        {Array.from({ length: 20 }, (_, i) => (
          <i key={i} style={{ background: i * 5 < value ? colour(i * 5) : '#445057' }} />
        ))}
      </span>
    </button>
  )
}

function momentName(risk: Risk, i: number) {
  return risk.drivers[i]?.tells.map((t) => t.title).join(' · ') ?? 'Signal shifts'
}

// Keep the largest observation in each display column, including peaks
// shorter than a pixel. The source frame index doubles as the seek target.
function trace(risk: Risk, frames: Frame[], duration: number) {
  const bins = new Int32Array(Math.min(1600, frames.length)).fill(-1)
  for (let i = 0; i < frames.length; i++) {
    const x = Math.min(bins.length - 1, Math.floor((frames[i][0] * bins.length) / duration))
    if (risk.scores[i] >= 0 && (bins[x] < 0 || risk.scores[i] > risk.scores[bins[x]])) bins[x] = i
  }
  return bins
}
const Ink = memo(function Ink({ bins, risk }: { bins: Int32Array; risk: Risk }) {
  let line = '',
    area = '',
    last = -1
  for (let i = 0; i < bins.length; i++) {
    const n = bins[i]
    if (n < 0) continue
    const drawing = last >= 0 && risk.runs[n] === risk.runs[bins[last]]
    if (!drawing && last >= 0) area += 'L' + (last + 0.35) + ' 100 Z '
    const point = i + ' ' + (100 - risk.scores[n]) + ' '
    line += (drawing ? 'L' : 'M') + point
    area += (drawing ? 'L' : 'M' + i + ' 100 L') + point
    last = i
  }
  if (last >= 0) area += 'L' + (last + 0.35) + ' 100 Z'
  return (
    <svg viewBox={'0 0 ' + bins.length + ' 100'} preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="risk-strength" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="100" y2="0">
          <stop stopColor="#5ce3b0" />
          <stop offset=".3" stopColor="#9cebb7" />
          <stop offset=".52" stopColor="#ffc06b" />
          <stop offset=".76" stopColor="#ff8574" />
        </linearGradient>
      </defs>
      <path d={area} fill="url(#risk-strength)" opacity=".26" />
      <path
        d={line}
        fill="none"
        stroke="url(#risk-strength)"
        strokeWidth="1.55"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
})

export function RiskChart({
  risk,
  frames,
  current,
  explain,
  duration,
  jump,
  replay,
  change,
}: Base & {
  duration: number
  jump: (time: number) => void
  replay: Replay
  change: (s: WindowSeconds) => void
}) {
  const bins = useMemo(() => trace(risk, frames, duration), [risk, frames, duration])
  const [over, setOver] = useState<number | null>(null)
  const paper = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(300)
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(paper.current!)
    return () => observer.disconnect()
  }, [])
  const top = risk.peaks.slice(0, 3)
  // Keep nearby pins at their exact timestamp and stagger only the labels.
  const levels: number[] = []
  for (const i of top) {
    const y = risk.scores[i]
    const available = (level: number) =>
      levels.every(
        (v, j) =>
          Math.abs(level - v) >= 29 || (Math.abs(frames[i][0] - frames[top[j]][0]) * width) / duration > 23,
      )
    const lanes = [0, 33, 66, 100].sort((a, b) => Math.abs(y - a) - Math.abs(y - b))
    levels.push(available(y) ? y : (lanes.find(available) ?? y))
  }
  const x = (i: number) => (100 * frames[i][0]) / duration + '%'
  const select = (i: number) => {
    setOver(null)
    jump(frames[i][0] + 0.0001)
  }
  function nearest(clientX: number, box: DOMRect) {
    const x = ((clientX - box.left) * bins.length) / box.width
    const radius = Math.ceil((6 * bins.length) / box.width)
    let best = -1
    for (let i = Math.max(0, Math.floor(x - radius)); i <= Math.min(bins.length - 1, x + radius); i++) {
      const k = bins[i]
      if (
        k >= 0 &&
        (best < 0 ||
          risk.scores[k] > risk.scores[best] ||
          (risk.scores[k] === risk.scores[best] &&
            Math.abs(frames[k][0] - (x * duration) / bins.length) <
              Math.abs(frames[best][0] - (x * duration) / bins.length)))
      )
        best = k
    }
    return best < 0 ? null : best
  }
  const hover = over != null && risk.scores[over] >= 0 ? over : null
  const shown = hover ?? current
  return (
    <section className="risk-chart" aria-label="Lie risk timeline">
      <div className="risk-history">
        <div className="risk-heading">
          <button onClick={explain}>
            Lie risk <Info size={14} />
          </button>
          <span className="number" style={{ color: colour(risk.scores[shown]) }}>
            {scoreText(risk.scores[shown])}/100
          </span>
          <small>{hover === null ? 'Game score' : timecode(frames[hover][0], true)}</small>
          <select
            value={risk.seconds}
            aria-label="Risk timing"
            onChange={(e) => change(+e.target.value as WindowSeconds)}
          >
            <option value="0">Overlapping</option>
            <option value="2">Within 2s</option>
            <option value="4">Within 4s</option>
          </select>
        </div>
        <div
          ref={paper}
          className="risk-paper"
          onPointerMove={(e) => {
            if (e.pointerType !== 'touch')
              setOver(nearest(e.clientX, e.currentTarget.getBoundingClientRect()))
          }}
          onPointerLeave={() => setOver(null)}
          onClick={(e) => {
            const i = nearest(e.clientX, e.currentTarget.getBoundingClientRect())
            if (i != null) select(i)
          }}
        >
          <div className="risk-y">
            <span>100</span>
            <span>50</span>
            <span>0</span>
          </div>
          <Ink bins={bins} risk={risk} />
          <i className="risk-cursor" style={{ left: x(current) }} />
          {hover != null && <i className="risk-cursor hover" style={{ left: x(hover) }} />}
          {top.map((i, n) => (
            <button
              key={i}
              className="risk-pin"
              aria-label={'Jump to peak ' + (n + 1) + ' at ' + timecode(frames[i][0], true)}
              title={momentName(risk, i)}
              style={{ left: x(i), bottom: levels[n] + '%', color: colour(risk.scores[i]) }}
              onClick={(e) => {
                e.stopPropagation()
                select(i)
              }}
              onPointerMove={(e) => {
                e.stopPropagation()
                setOver(i)
              }}
            >
              {n + 1}
              {levels[n] !== risk.scores[i] && (
                <i
                  aria-hidden="true"
                  style={{
                    height: Math.abs(levels[n] - risk.scores[i]) * 0.82 - 9,
                    [levels[n] > risk.scores[i] ? 'top' : 'bottom']: '100%',
                  }}
                />
              )}
            </button>
          ))}
          <div className="risk-x">
            {[0, 0.25, 0.5, 0.75, 1].map((n) => (
              <span key={n}>{timecode(duration * n)}</span>
            ))}
          </div>
        </div>
      </div>
      <div className="ranked">
        <h2>Top moments</h2>
        {!top.length && <p className="quiet">No peaks in this selection.</p>}
        {top.map((i, n) => (
          <div
            key={i}
            className="rank"
            aria-current={i === current}
            onPointerEnter={() => setOver(i)}
            onPointerLeave={() => setOver(null)}
          >
            <button className="peak-jump" onClick={() => select(i)} title={momentName(risk, i)}>
              <span>{n + 1}</span>
              <strong style={{ color: colour(risk.scores[i]) }}>{risk.scores[i]}</strong>
              <span className="peak-name">{momentName(risk, i)}</span>
              <span className="number">{timecode(frames[i][0], true)}</span>
            </button>
            <button
              className="peak-play"
              aria-label={'Replay peak ' + (n + 1)}
              onClick={() => replay(clip(risk, frames, i))}
            >
              <Play fill="currentColor" size={13} />
            </button>
          </div>
        ))}
      </div>
    </section>
  )
}

export function RiskDialog({
  risk,
  frames,
  current,
  shifts,
  inspect,
  close,
  replay,
}: Omit<Base, 'explain'> & {
  shifts: number
  inspect: (tell: Tell) => void
  close: () => void
  replay: Replay
}) {
  const score = risk.scores[current]
  const source = risk.drivers[current]
  return (
    <Dialog title="Lie risk" close={close}>
      <div className="risk-detail">
        <strong style={{ color: colour(score) }}>{scoreText(score)} / 100</strong>
        <span className="number">{timecode(frames[current][0], true)}</span>
      </div>
      <p>This game score rewards clusters of tells. It can’t estimate the probability of a lie.</p>
      {score < 0 ? (
        <p>No face tracked in this selection.</p>
      ) : (
        <>
          {source && (
            <div className="risk-causes">
              {source.tells.map((t) => (
                <button
                  key={t.kind}
                  onClick={() => {
                    close()
                    inspect(t)
                  }}
                >
                  <span className="number">{timecode(t.at, true)}</span>
                  {t.title}
                  <ChevronRight size={14} />
                </button>
              ))}
            </div>
          )}
          {Object.entries(breakdown(risk, current, shifts)).map(([label, value]) =>
            value ? (
              <div key={label} className="risk-points">
                <span>{label}</span>
                <strong className="number">
                  {value > 0 ? '+' : ''}
                  {value}
                </strong>
              </div>
            ) : null,
          )}
          {source?.patterns.map((name) => (
            <a
              key={name}
              className="reading-link"
              href={patterns[name].url}
              target="_blank"
              rel="noreferrer"
            >
              {patterns[name].label} ↗
            </a>
          ))}
          <p className="risk-method">
            The strongest tell or combination counts once. Points fade over two seconds. Each signal shift
            adds four points.
          </p>
          <button
            className="analyse replay"
            onClick={() => {
              close()
              replay(clip(risk, frames, current))
            }}
          >
            <RotateCcw size={16} />
            Replay moment
          </button>
        </>
      )}
    </Dialog>
  )
}
