import { memo, useMemo } from 'react'
import { ArrowRight } from 'lucide-react'
import { gazeDensity } from './chartData'
import type { Analysis } from './model'
import { groups } from './TellReview'
import { filterTells, type Tell } from './tells'
import './gaze.css'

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
      <g stroke={groups.Eyes.ink} strokeLinecap="round">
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

export function Gaze({
  data,
  runs,
  current,
  tells,
  jump,
}: EyeProps & { current: number; tells: Tell[]; jump: (time: number) => void }) {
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
          <button onClick={() => jump(next.at + 0.0001)} aria-label="Jump to next gaze shift">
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
