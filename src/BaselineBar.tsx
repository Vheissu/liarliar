import { useCallback, useState, type FormEvent } from 'react'
import { Pencil, Play, Scale, Sparkles, X } from 'lucide-react'
import { measures, validBaseline, type Change, type Range } from './baseline'
import { parseTimes } from './behaviour'
import { timecode, type Report } from './model'
import { groups } from './TellReview'
import './baseline.css'

const key = (id: string) => 'liarliar.baseline.' + id

function saved(report: Report): Range | null {
  try {
    const text = localStorage.getItem(key(report.id))
    if (text === '') return null
    if (text) {
      const [start, end] = text.split('-').map(Number)
      return validBaseline({ start, end }, report.duration)
    }
  } catch {
    /* Storage is blocked or holds an old value. */
  }
  return report.baseline ? { start: report.baseline[0], end: report.baseline[1] } : null
}

export function useBaseline(report: Report) {
  const [range, setRange] = useState(() => saved(report))
  const [editing, edit] = useState(false)
  const set = useCallback(
    (next: Range | null) => {
      setRange(next)
      edit(false)
      try {
        // An empty value remembers that the person cleared a suggested one.
        localStorage.setItem(key(report.id), next ? next.start.toFixed(3) + '-' + next.end.toFixed(3) : '')
      } catch {
        /* The current session still works. */
      }
    },
    [report.id],
  )
  return { range, set, editing, edit }
}

export function BaselineBar({
  control,
  duration,
  now,
  suggest,
  play,
  follow,
}: {
  control: ReturnType<typeof useBaseline>
  duration: number
  now: () => number
  suggest: () => Range | null
  play: (range: Range) => void
  // Focus on whoever appears at this time. Missing when a focus is set.
  follow?: (time: number) => void
}) {
  const { range, set, editing, edit } = control
  if (editing)
    return <Editor {...{ range, set, duration, now, suggest, follow }} close={() => edit(false)} />
  if (!range) return null
  return (
    <div className="scope-chip">
      <Scale size={16} className="mint" />
      <button onClick={() => play(range)} title="Play the baseline">
        Baseline{' '}
        <span className="number">
          {timecode(range.start)}–{timecode(range.end)}
        </span>
        <Play size={12} fill="currentColor" />
      </button>
      <button aria-label="Edit baseline" title="Edit baseline" onClick={() => edit(true)}>
        <Pencil size={14} />
      </button>
      <button aria-label="Clear baseline" title="Clear baseline" onClick={() => set(null)}>
        <X size={16} />
      </button>
    </div>
  )
}

function Editor({
  range,
  set,
  duration,
  now,
  suggest,
  follow,
  close,
}: {
  range: Range | null
  set: (range: Range) => void
  duration: number
  now: () => number
  suggest: () => Range | null
  follow?: (time: number) => void
  close: () => void
}) {
  const [only, setOnly] = useState(true)
  const [start, setStart] = useState(range ? timecode(range.start, true) : '')
  const [end, setEnd] = useState(range ? timecode(range.end, true) : '')
  const [error, setError] = useState('')
  function submit(e: FormEvent) {
    e.preventDefault()
    try {
      if (!start.trim() || !end.trim()) throw new Error('Mark a start and an end, or use the suggestion.')
      const next = validBaseline({ start: parseTimes(start)[0], end: parseTimes(end)[0] }, duration)
      set(next)
      // One person’s baseline says nothing about anyone else on screen.
      if (follow && only) follow((next.start + next.end) / 2)
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const field = (label: string, value: string, change: (text: string) => void) => (
    <div className="baseline-field">
      <label htmlFor={'baseline-' + label}>{label}</label>
      <input
        id={'baseline-' + label}
        className="number"
        value={value}
        placeholder="00:00"
        onChange={(e) => {
          change(e.target.value)
          setError('')
        }}
      />
      <button
        type="button"
        onClick={() => {
          change(timecode(now(), true))
          setError('')
        }}
      >
        Mark here
      </button>
    </div>
  )
  return (
    <form className="baseline-editor" onSubmit={submit}>
      <p>
        <strong>Set a baseline</strong>
        Find a stretch where they talk about something easy, such as their name or their job. Everything
        else is compared with it. One camera angle works best.
      </p>
      <div className="baseline-fields">
        {field('Start', start, setStart)}
        {field('End', end, setEnd)}
      </div>
      <div className="baseline-actions">
        <button
          type="button"
          onClick={() => {
            const found = suggest()
            if (found) {
              setStart(timecode(found.start, true))
              setEnd(timecode(found.end, true))
              setError('')
            } else setError('No calm stretch of speech stood out. Mark one yourself.')
          }}
        >
          <Sparkles size={15} />
          Find a calm stretch
        </button>
        {follow && (
          <label title="Leave out everyone else, since the baseline only describes one person">
            <input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} />
            Follow this person
          </label>
        )}
        <span className="grow" />
        <button type="button" onClick={close}>
          Cancel
        </button>
        <button className="analyse" type="submit">
          Use baseline
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </form>
  )
}

const amount = (n: number) => (n >= 20 ? Math.round(n) : n.toFixed(1))

// Each bar grows from the middle: right for more than usual, left for less.
export function Differences({ changes }: { changes: Change[] }) {
  return (
    <div className="differences">
      <h3>Compared with their baseline</h3>
      {!changes.length && <p>Nothing to compare here. Tracking or speech is missing.</p>}
      {changes.map(({ measure, now, usual, ratio, notable }) => {
        const { title, unit, group } = measures[measure]
        const reach = Math.max(-1, Math.min(1, Math.log2(ratio) / 2)) * 50
        return (
          <div key={measure} className={notable ? 'notable' : ''}>
            <span>{title}</span>
            <span className="difference-bar" aria-hidden="true">
              <i
                style={{
                  left: Math.min(50, 50 + reach) + '%',
                  width: Math.abs(reach) + '%',
                  background: notable ? groups[group].colour : undefined,
                }}
              />
            </span>
            <span className="number" title={unit}>
              {amount(usual)} → {amount(now)} <small>{unit}</small>
            </span>
          </div>
        )
      })}
    </div>
  )
}
