import { memo, useCallback, useMemo, useRef, useState, useEffect } from 'react'
import { ArrowUpRight, ChevronLeft, ChevronRight, Play } from 'lucide-react'
import { finish, onset, patterns, type Combination, type WindowSeconds } from './combinations'
import { groups } from './TellReview'
import { timecode } from './model'
import type { Tell } from './tells'
import './combinations.css'

type Props = {
  items: Combination[]
  selected: Tell[]
  time: number
  duration: number
  seconds: WindowSeconds
  change: (value: WindowSeconds) => void
  seek: (t: number) => void
  replay: (c: Combination) => void
  inspect: (t: Tell) => void
}
const describe = (c: Combination) => timecode(c.at, true) + ' · ' + c.tells.map((t) => t.title).join(', ')

const Overview = memo(function Overview({
  items,
  active,
  duration,
  choose,
}: {
  items: Combination[]
  active: Combination
  duration: number
  choose: (item: Combination) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [slots, setSlots] = useState(40)
  useEffect(() => {
    const observer = new ResizeObserver(([e]) =>
      setSlots(Math.max(1, Math.floor(e.contentRect.width / 19))),
    )
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [])
  const peak = Math.max(3, ...items.map((i) => i.tells.length))
  // Keep adjacent hits usable even when several seconds fit into one pixel.
  const bins = new Map<number, Combination[]>()
  for (const item of items) {
    const k = Math.min(slots - 1, Math.floor((item.at / duration) * slots))
    if (!bins.has(k)) bins.set(k, [])
    bins.get(k)!.push(item)
  }
  return (
    <div className="combo-plot" ref={ref} style={{ backgroundSize: '100% ' + 100 / peak + '%' }}>
      <span className="combo-y">{peak}</span>
      <span className="combo-y zero">0</span>
      {[...bins].map(([key, bin]) => (
        <div
          className="combo-bin"
          key={key}
          style={{ left: (100 * key) / slots + '%', width: 100 / slots + '%' }}
        >
          {bin.map((item, i) => (
            <button
              key={i}
              aria-label={describe(item)}
              title={describe(item)}
              aria-pressed={active === item}
              onClick={() => choose(item)}
            >
              {item.tells.map((t) => (
                <i
                  key={t.kind}
                  style={{ backgroundColor: groups[t.group].colour, height: 100 / peak + '%' }}
                />
              ))}
            </button>
          ))}
        </div>
      ))}
      <div className="combo-ticks">
        {[0, 0.25, 0.5, 0.75, 1].map((n) => (
          <span key={n}>{timecode(duration * n)}</span>
        ))}
      </div>
    </div>
  )
})

function Breakdown({
  item,
  time,
  inspect,
}: {
  item: Combination
  time: number
  inspect: Props['inspect']
}) {
  const width = Math.max(0.001, item.end - item.start)
  const x = (v: number) => (100 * (v - item.start)) / width + '%'
  return (
    <div className="combo-rows">
      {item.tells.map((t) => {
        const { icon: Icon, colour } = groups[t.group]
        return (
          <button
            key={t.kind}
            onClick={() => inspect(t)}
            aria-label={'Details for ' + t.title + ' in combination'}
            title={t.title + ' · ' + timecode(t.at, true)}
          >
            <Icon size={15} color={colour} />
            <span>{t.title}</span>
            <span className="combo-range">
              <i
                style={{
                  left: x(onset(t)),
                  right: (100 * (item.end - finish(t))) / width + '%',
                  background: colour,
                }}
              />
              <b style={{ left: x(t.at) }} />
              {time >= item.start && time <= item.end && <em style={{ left: x(time) }} />}
            </span>
            <span className="number">+{(t.at - item.tells[0].at).toFixed(2)}s</span>
          </button>
        )
      })}
    </div>
  )
}

export function Combinations({
  items,
  selected,
  time,
  duration,
  seconds,
  change,
  seek,
  replay,
  inspect,
}: Props) {
  const [pin, setPin] = useState<Combination | null>(null)
  const [mode, setMode] = useState('all')
  const filtered = useMemo(() => {
    const visible = new Set(selected)
    return items.filter(
      (c) =>
        c.tells.some((t) => visible.has(t)) &&
        (mode === 'all' || (mode === 'three' ? c.tells.length >= 3 : c.patterns.length > 0)),
    )
  }, [items, selected, mode])
  const current = filtered
    .filter((c) => time >= c.start && time <= c.end)
    .sort((a, b) => Math.abs(a.at - time) - Math.abs(b.at - time))[0]
  const active =
    (pin && filtered.includes(pin) && (!current || (time >= pin.start && time <= pin.end))
      ? pin
      : current) ?? filtered[0]
  const index = filtered.indexOf(active)
  const choose = useCallback(
    (item: Combination) => {
      setPin(item)
      seek(item.at + 0.0001)
    },
    [seek],
  )
  return (
    <section className="combinations" aria-label="Tell combinations">
      <div className="combo-overview">
        <div className="combo-header">
          <h2>
            Combinations <span>{filtered.length}</span>
          </h2>
          <select
            aria-label="Combination timing"
            value={seconds}
            onChange={(e) => change(+e.target.value as WindowSeconds)}
          >
            <option value="0">Overlapping</option>
            <option value="2">Within 2s</option>
            <option value="4">Within 4s</option>
          </select>
          <select aria-label="Filter combinations" value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="all">2+ tells</option>
            <option value="three">3+ tells</option>
            <option value="study">Research notes</option>
          </select>
        </div>
        {active ? (
          <Overview {...{ active, duration, choose }} items={filtered} />
        ) : (
          <p className="quiet">No combinations match this selection.</p>
        )}
      </div>
      {active && (
        <div className="combo-detail">
          <div className="combo-header">
            <button
              className="combo-replay"
              onClick={() => {
                setPin(active)
                replay(active)
              }}
              aria-label={'Replay combination at ' + timecode(active.at, true)}
            >
              <Play size={14} fill="currentColor" />
              {timecode(active.at, true)}
            </button>
            <span title="Shared time across every detection window, or the gap between the first and last markers">
              {active.overlap > 0
                ? Math.round(active.overlap * 1000) + ' ms overlap'
                : (active.tells.at(-1)!.at - active.tells[0].at).toFixed(2) + ' s apart'}
            </span>
            <div className="combo-nav">
              <button
                aria-label="Previous combination"
                disabled={filtered.length < 2}
                onClick={() => choose(filtered[(index + filtered.length - 1) % filtered.length])}
              >
                <ChevronLeft size={16} />
              </button>
              {index + 1} / {filtered.length}
              <button
                aria-label="Next combination"
                disabled={filtered.length < 2}
                onClick={() => choose(filtered[(index + 1) % filtered.length])}
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
          <Breakdown item={active} {...{ time, inspect }} />
          {active.patterns.map((id) => {
            const p = patterns[id]
            return (
              <p className="combo-note" key={id}>
                <strong>{p.label}</strong> {p.note}{' '}
                <a href={p.url} target="_blank" rel="noreferrer">
                  {p.source} <ArrowUpRight size={12} />
                </a>
              </p>
            )
          })}
        </div>
      )}
    </section>
  )
}
