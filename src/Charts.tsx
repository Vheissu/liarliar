import { memo, useMemo, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { groupCounts, activityBins, gazeDensity } from './chartData'
import { groups } from './TellReview'
import { timecode, type Analysis } from './model'
import { eyeFilters, filterTells, type Tell, type TellGroup } from './tells'
import './charts.css'

const order = Object.keys(groups) as TellGroup[]
type Filter = (name: string) => void
type Jump = (time: number) => void

const Mix = memo(function Mix({
  tells,
  filter,
  choose,
}: {
  tells: Tell[]
  filter: string
  choose: Filter
}) {
  const totals = groupCounts(tells)
  const [hover, setHover] = useState<TellGroup | null>(null)
  const current = filter in eyeFilters ? 'Eyes' : filter
  const active = hover ?? current
  const toggle = (key: TellGroup) => choose(key === filter ? 'All tells' : key)
  let offset = 0
  return (
    <section className="mix" aria-label="Tell breakdown">
      <div className="dial">
        <svg viewBox="0 0 112 112" aria-hidden="true">
          <circle
            cx="56"
            cy="56"
            r="53"
            fill="none"
            stroke="#445057"
            strokeDasharray=".7 3.46"
            strokeWidth="3"
          />
          <circle cx="56" cy="56" r="44" fill="none" stroke="#222d33" strokeWidth="11" />
          {order.map((key) => {
            const count = totals.get(key)
            if (!count) return null
            const start = offset,
              length = (100 * count) / tells.length
            offset += length
            const span = totals.size === 1 ? 100 : length - Math.min(0.7, length * 0.2)
            return (
              <circle
                key={key}
                cx="56"
                cy="56"
                r="44"
                pathLength="100"
                fill="none"
                transform="rotate(-90 56 56)"
                stroke={groups[key].colour}
                strokeDasharray={span + ' ' + (100 - span)}
                strokeDashoffset={-start}
                strokeWidth={active === key ? 14 : 11}
                opacity={active === key || active === 'All tells' ? 1 : 0.38}
                onPointerEnter={() => setHover(key)}
                onPointerLeave={() => setHover(null)}
                onClick={() => toggle(key)}
              />
            )
          })}
        </svg>
        <button onClick={() => choose('All tells')} title="Show all tells" aria-label="Show all tells">
          <strong>{hover ? (totals.get(hover) ?? 0) : tells.length}</strong>
          {hover ?? (tells.length === 1 ? 'Tell' : 'Tells')}
        </button>
      </div>
      <div className="mix-labels">
        {order.map((key) => (
          <button
            key={key}
            disabled={!totals.get(key) && current !== key}
            aria-pressed={current === key}
            onClick={() => toggle(key)}
            onPointerEnter={() => {
              if (totals.has(key)) setHover(key)
            }}
            onPointerLeave={() => setHover(null)}
          >
            <i style={{ backgroundColor: groups[key].colour }} />
            {key}
            <span className="number">{totals.get(key) ?? 0}</span>
          </button>
        ))}
      </div>
    </section>
  )
})

function Activity({
  tells,
  duration,
  time,
  jump,
}: {
  tells: Tell[]
  duration: number
  time: number
  jump: Jump
}) {
  const { bins, step, peak } = useMemo(() => activityBins(tells, duration), [tells, duration])
  const [hover, setHover] = useState<number | null>(null)
  const bin = hover == null ? null : bins[hover]
  const label =
    step === 60
      ? 'minute'
      : step === 1
        ? 'second'
        : step > 60 && step % 60 === 0
          ? step / 60 + ' min'
          : step + ' s'
  const cursor = (100 * time) / Math.max(duration, 0.01)
  const ticks = duration < 4 ? [0, 1] : duration >= 3600 ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]
  const bars = useMemo(
    () =>
      bins.map((b, i) => {
        const size = b.items.length
        const name =
          timecode(b.start) + ' – ' + timecode(b.end) + ' · ' + size + (size === 1 ? ' tell' : ' tells')
        return (
          <button
            type="button"
            key={i}
            style={{ flexGrow: (b.end - b.start) / step }}
            aria-disabled={!size}
            tabIndex={size ? 0 : -1}
            aria-label={name}
            onPointerEnter={() => setHover(i)}
            onFocus={() => setHover(i)}
            onBlur={() => setHover(null)}
            onClick={() => {
              if (size) jump(b.items[0].at + 0.0001)
            }}
          >
            {order.map((g) => {
              const n = b.counts.get(g)
              return n ? (
                <i key={g} style={{ height: (100 * n) / peak + '%', background: groups[g].colour }} />
              ) : null
            })}
          </button>
        )
      }),
    [bins, peak, step, jump],
  )
  return (
    <section className="activity-chart" aria-label="Tell activity">
      <div className="plot-title">
        <h2>Activity</h2>
        <span>
          {bin
            ? timecode(bin.start) + ' · ' + bin.items.length + (bin.items.length === 1 ? ' tell' : ' tells')
            : 'Tells per ' + label}
        </span>
      </div>
      <div className="histogram" onPointerLeave={() => setHover(null)}>
        <div className="counts" aria-hidden="true">
          <span>{peak}</span>
          <span>0</span>
        </div>
        {bars}
        <i className="activity-time" style={{ left: cursor + '%' }} />
        <div className="activity-axis" aria-hidden="true">
          {ticks.map((x) => (
            <span key={x} style={{ left: 100 * x + '%' }}>
              {timecode(duration * x)}
            </span>
          ))}
        </div>
      </div>
    </section>
  )
}

type EyeProps = { data: Analysis; runs: Int32Array }
const Density = memo(function Density({ data, runs }: EyeProps) {
  const cells = gazeDensity(data.eyes, runs)
  const layers = Array<string>(10).fill('')
  for (const c of cells) layers[Math.round(c.intensity * 9)] += 'M' + c.x * 2 + ' ' + c.y * 2 + 'h.01'
  return (
    <>
      <path d="M-100 0H100 M0-54V54" stroke="#52636e" strokeDasharray="2 4" fill="none" />
      {[16, 32, 48].map((r) => (
        <ellipse key={r} rx={r * 1.7} ry={r} stroke="#303f48" fill="none" />
      ))}
      <path d="M-100 -40v-10h10M100 -40v-10h-10M-100 40v10h10M100 40v10h-10" stroke="#536873" fill="none" />
      <g stroke={groups.Eyes.colour} strokeLinecap="round">
        {layers.map(
          (d, i) => d && <path key={i} d={d} opacity={0.12 + i * 0.08} strokeWidth={2.5 + i * 0.21} />,
        )}
      </g>
      {!cells.length && (
        <text textAnchor="middle" fontSize="11" fill="#ccd8df" y="3">
          No reading
        </text>
      )}
    </>
  )
})

function Gaze({
  data,
  runs,
  current,
  tells,
  jump,
  choose,
}: EyeProps & { current: number; tells: Tell[]; jump: Jump; choose: Filter }) {
  const {
    signals: { frames },
    eyes,
  } = data
  const t = frames[current][0]
  const shifts = useMemo(() => filterTells(tells, 'Gaze shifts'), [tells])
  const next = shifts.find((tell) => tell.at > t + 0.05) ?? shifts[0]
  const now = runs[current] ? eyes[current] : null
  const trail = []
  for (
    let i = current;
    i > 0 && runs[current] && runs[i - 1] === runs[current] && frames[i - 1][0] >= t - 3;
    i--
  ) {
    const a = eyes[i],
      b = eyes[i - 1]
    if (!a || !b) continue
    trail.push(
      <line
        key={i}
        x1={a.x * 2}
        y1={a.y * 2}
        x2={b.x * 2}
        y2={b.y * 2}
        opacity={1 - (0.85 * (t - frames[i][0])) / 3}
      />,
    )
  }
  return (
    <section className="gaze-chart" aria-label="Gaze trail">
      <div className="plot-title">
        <h2>Gaze trail</h2>
        {next && (
          <button
            onClick={() => {
              choose('Gaze shifts')
              jump(next.at + 0.0001)
            }}
            aria-label="Jump to next gaze shift"
          >
            Next shift <ArrowRight size={14} />
          </button>
        )}
      </div>
      <div className="scope">
        <svg viewBox="-108 -62 216 124" role="img" aria-label="Iris positions with a three-second trail">
          <Density {...{ data, runs }} />
          <g stroke="#ffffff" strokeWidth="1.85" strokeLinecap="round">
            {trail.reverse()}
          </g>
          {now && (
            <g transform={'translate(' + now.x * 2 + ' ' + now.y * 2 + ')'}>
              <circle r="6" fill="#0e1b20" stroke="#fff" strokeWidth="1.2" />
              <circle r="2.5" fill="white" />
              <path d="M-13 0h4M9 0h4M0-13v4M0 9v4" stroke="#fff" />
            </g>
          )}
        </svg>
        <div
          className="axis-readings"
          title="Iris position as a percentage of eye width. X increases to the right and Y increases downwards."
        >
          {(['x', 'y'] as const).map((axis) => (
            <span key={axis}>
              {axis.toUpperCase()}
              <strong className="number">{now ? now[axis].toFixed(1) + '%' : '–'}</strong>
            </span>
          ))}
        </div>
      </div>
    </section>
  )
}

export function Charts({
  data,
  runs,
  current,
  tells,
  filter,
  selected,
  jump,
  choose,
}: EyeProps & {
  current: number
  tells: Tell[]
  filter: string
  selected: Tell[]
  jump: Jump
  choose: Filter
}) {
  return (
    <div className="charts">
      <Mix {...{ tells, filter, choose }} />
      <Activity
        tells={selected}
        duration={data.report.duration}
        time={data.signals.frames[current][0]}
        jump={jump}
      />
      <Gaze {...{ data, runs, current, tells, jump, choose }} />
    </div>
  )
}
