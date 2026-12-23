import { useMemo, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Play,
  Scale,
  Scissors,
} from 'lucide-react'
import { compareProfiles, profile, type Profile } from './baseline'
import { Differences } from './BaselineBar'
import { finish, onset, patterns, type Combination } from './combinations'
import { lookAt } from './looks'
import { timecode, type Analysis } from './model'
import { breakdown, type Moment, type Risk } from './risk'
import { momentAround, riskColour } from './Roll'
import { LookNote, SecondLook } from './SecondLook'
import { groups, TellBody } from './TellReview'
import type { Tell } from './tells'
import './moment.css'

const counted = (n: number, one: string) => n + ' ' + one + (n === 1 ? '' : 's')

// Everything flagged around the playhead, with the reasons behind the score.
export function MomentPanel({
  data,
  risk,
  runs,
  current,
  time,
  shifts,
  tells,
  combos,
  open,
  inspect,
  dismiss,
  jump,
  replay,
  makeClip,
  usual,
  setBaseline,
  hasKey,
}: {
  data: Analysis
  risk: Risk
  runs: Int32Array
  current: number
  time: number
  shifts: number
  tells: Tell[]
  combos: Combination[]
  // The tell whose details are showing.
  open: Tell | undefined
  inspect: (tell: Tell | null) => void
  dismiss: (tell: Tell) => void
  jump: (time: number) => void
  replay: (moment: Moment) => void
  makeClip: (moment: Moment, title: string) => void
  // How this person behaves in the chosen baseline.
  usual: Profile | null
  setBaseline: () => void
  hasKey: boolean
}) {
  const [mode, setMode] = useState('all')
  const [looks, setLooks] = useState(data.looks)
  const { frames } = data.signals
  const score = risk.scores[current]
  const driver = score > 0 ? risk.drivers[current] : undefined
  const items = useMemo(() => {
    const list = driver?.tells ?? []
    return open && !list.includes(open) ? [open, ...list].sort((a, b) => a.at - b.at) : list
  }, [driver, open])
  const from = Math.min(...items.map(onset))
  const to = Math.max(from + 0.001, ...items.map((t) => Math.max(finish(t), t.at)))
  const x = (t: number) => (100 * (t - from)) / (to - from) + '%'
  const steps = useMemo(
    () =>
      combos.filter(
        (c) => mode === 'all' || (mode === 'three' ? c.tells.length >= 3 : c.patterns.length > 0),
      ),
    [combos, mode],
  )
  const later = steps.find((c) => c.at > time + 0.05)
  const earlier = steps.findLast((c) => c.at < time - 0.05)
  const here = steps.findIndex((c) => Math.abs(c.at - time) <= 0.05)
  const next = tells.find((t) => t.at > time + 0.05)
  const moment =
    items.length > 0
      ? { at: open?.at ?? driver!.at, start: Math.min(from, ...items.map((t) => t.start)), end: to }
      : momentAround(risk, frames, current)
  // Half-second steps keep the numbers readable during playback.
  const middle = Math.round(time * 2) / 2
  const changes = useMemo(
    () => usual && compareProfiles(profile(frames, runs, { start: middle - 5, end: middle + 5 }), usual),
    [usual, frames, runs, middle],
  )
  const points = Object.entries(breakdown(risk, current, shifts)).filter(([, n]) => n)
  return (
    <section className="moment" aria-label="This moment">
      <header>
        <div className="moment-score">
          <strong className="number" style={{ color: riskColour(score) }}>
            {score < 0 ? '–' : score}
          </strong>
          <span>
            Lie risk at <span className="number">{timecode(time, true)}</span>
          </span>
        </div>
        <div className="moment-actions">
          <button
            title="Make a clip of this moment"
            aria-label="Make a clip of this moment"
            onClick={() => makeClip(moment, items.map((t) => t.title).join(', ') || 'Custom highlight')}
          >
            <Scissors size={16} />
          </button>
          <button className="moment-replay" onClick={() => replay(moment)}>
            <Play size={13} fill="currentColor" />
            Replay
          </button>
        </div>
      </header>
      {items.length > 0 ? (
        <ul className="moment-tells">
          {items.map((t) => {
            const { icon: Icon, colour, ink } = groups[t.group]
            const shown = t === open
            const look = lookAt(looks, t)
            return (
              <li key={t.kind + t.at}>
                <button aria-expanded={shown} onClick={() => inspect(shown ? null : t)}>
                  <Icon size={16} color={ink} />
                  <span className="moment-name">{t.title}</span>
                  <span className="number">+{(t.at - items[0].at).toFixed(1)}s</span>
                  <ChevronDown size={15} />
                  <span className="moment-bar" aria-hidden="true">
                    <i
                      style={{
                        left: x(onset(t)),
                        right: 100 - (100 * (Math.max(finish(t), t.at) - from)) / (to - from) + '%',
                        background: colour,
                      }}
                    />
                    <b style={{ left: x(t.at) }} />
                    {time >= from && time <= to && <em style={{ left: x(time) }} />}
                  </span>
                </button>
                {look && <LookNote look={look} dismiss={() => dismiss(t)} />}
                {shown && <TellBody tell={t} {...{ data, runs, jump, dismiss }} />}
              </li>
            )
          })}
        </ul>
      ) : (
        <div className="moment-empty">
          <p>
            {score < 0
              ? 'No face is tracked here.'
              : shifts
                ? counted(shifts, 'signal') + ' moved outside the usual range. No tells were flagged.'
                : 'Nothing was flagged here.'}
          </p>
          {next && (
            <button onClick={() => jump(next.at + 0.0001)}>
              {next.title} at <span className="number">{timecode(next.at)}</span>
              <ArrowRight size={14} />
            </button>
          )}
        </div>
      )}
      {hasKey && (
        <SecondLook
          id={data.report.id}
          tells={items}
          looks={looks}
          add={(more) => setLooks((all) => [...all, ...more])}
        />
      )}
      {driver?.patterns.map((id) => {
        const p = patterns[id]
        return (
          <p className="moment-note" key={id}>
            <strong>{p.label}</strong> {p.note}{' '}
            <a href={p.url} target="_blank" rel="noreferrer">
              {p.source}
              <ArrowUpRight size={12} />
            </a>
          </p>
        )
      })}
      {changes ? (
        <Differences changes={changes} />
      ) : (
        <button className="baseline-hint" onClick={setBaseline}>
          <Scale size={16} />
          Set a baseline to see what’s unusual for them
        </button>
      )}
      {points.length > 0 && (
        <details className="moment-points">
          <summary>How it scored {score}</summary>
          {points.map(([label, n]) => (
            <div key={label}>
              <span>{label}</span>
              <span className="number">{(n > 0 ? '+' : '−') + Math.abs(n)}</span>
            </div>
          ))}
          <p>Game points for tells that land together. They can’t tell you the odds of a lie.</p>
        </details>
      )}
      {combos.length > 0 && (
        <footer>
          <select aria-label="Filter combinations" value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="all">{counted(combos.length, 'combination')}</option>
            <option value="three">Three or more tells</option>
            <option value="study">With research notes</option>
          </select>
          <span className="number">
            {steps.length ? (here < 0 ? '–' : here + 1) + ' / ' + steps.length : 'None'}
          </span>
          <button
            aria-label="Previous combination"
            title="Previous combination"
            disabled={!earlier}
            onClick={() => earlier && jump(earlier.at + 0.0001)}
          >
            <ChevronLeft size={18} />
          </button>
          <button
            aria-label="Next combination"
            title="Next combination"
            disabled={!later}
            onClick={() => later && jump(later.at + 0.0001)}
          >
            <ChevronRight size={18} />
          </button>
        </footer>
      )}
    </section>
  )
}
