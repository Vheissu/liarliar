import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { ChevronLeft, ChevronRight, Clock3, UserRoundSearch, X } from 'lucide-react'
import { type Focus, parseTimes } from './behaviour'
import { fetchData, timecode, urlFor, type Analysis } from './model'
import { Dialog } from './Dialogs'

function reference(t: number) {
  const fractional = String(Math.round((t - Math.floor(t)) * 1000000))
    .padStart(6, '0')
    .replace(/0+$/, '')
  return timecode(t) + (fractional ? '.' + fractional : '')
}
function initialTimes({ report }: Analysis) {
  const params = new URLSearchParams(location.search)
  if (report.videoId && params.get('v') === report.videoId && params.has('focus'))
    return params.get('focus') || ''
  try {
    const saved = localStorage.getItem('liarliar.focus.' + report.id)
    if (saved != null) return saved
  } catch {
    /* Private browsing can block storage. */
  }
  return report.examples?.join(', ') || ''
}

export function useFocus(data: Analysis, jump: (t: number) => void, restore: (focus: Focus) => void) {
  const [focus, setFocus] = useState<Focus | null>(null)
  const [open, setOpen] = useState(false)
  const [text, setText] = useState(() => initialTimes(data))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [skip, setSkip] = useState(true)
  const request = useRef<AbortController | null>(null)
  const { report } = data
  const remember = useCallback(
    (examples: number[]) => {
      try {
        localStorage.setItem('liarliar.focus.' + report.id, examples.map(reference).join(', '))
      } catch {
        /* The current session still works. */
      }
    },
    [report.id],
  )

  const apply = useCallback(
    async (input: string, manual: boolean) => {
      request.current?.abort()
      const controller = new AbortController()
      request.current = controller
      setError('')
      try {
        const times = parseTimes(input, report.duration)
        setBusy(true)
        const result = await fetchData<Focus>(urlFor(report.id, 'focus'), {
          method: 'POST',
          headers: { 'X-Liar-Liar': '1', 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify(times),
        })
        if (controller.signal.aborted) return
        setFocus(result)
        setSkip(true)
        if (manual) {
          remember(result.examples)
          const url = new URL(location.href)
          if (url.searchParams.has('focus')) {
            url.searchParams.set('focus', result.examples.map(reference).join(','))
            window.history.replaceState(null, '', url)
          }
        }
        setOpen(false)
        if (manual) jump(times[0])
        else restore(result)
      } catch (e) {
        if (!controller.signal.aborted) {
          setError((e as Error).message)
          setOpen(true)
        }
      } finally {
        if (!controller.signal.aborted) setBusy(false)
      }
    },
    [jump, restore, report.id, report.duration, remember],
  )
  useEffect(() => {
    const input = initialTimes(data)
    if (input) void apply(input, false)
    return () => request.current?.abort()
  }, [data, apply])

  function close() {
    request.current?.abort()
    setOpen(false)
    setBusy(false)
    setError('')
  }
  function clear() {
    close()
    setFocus(null)
    setText('')
    remember([])
    if (new URLSearchParams(location.search).has('focus')) {
      const url = new URL(location.href)
      url.searchParams.delete('focus')
      window.history.replaceState(null, '', url)
    }
  }
  function edit() {
    if (focus) setText(focus.examples.map(reference).join(', '))
    setOpen(true)
  }
  return { focus, open, edit, close, clear, busy, error, text, setText, apply, skip, setSkip }
}

type Controller = ReturnType<typeof useFocus>
export function FocusDialog({ control, time }: { control: Controller; time: number }) {
  const { focus, close, clear, text, setText, busy, error, apply } = control
  function submit(e: FormEvent) {
    e.preventDefault()
    void apply(text, true)
  }
  return (
    <Dialog title="Focus on a person" close={close}>
      <form className="focus-form" onSubmit={submit}>
        <p>Pick one or more times when the box tracks the same face. Matching runs locally.</p>
        <label htmlFor="examples">Timestamps</label>
        <input
          autoFocus
          id="examples"
          placeholder="01:55, 23:05"
          value={text}
          onChange={(e) => setText(e.target.value)}
          disabled={busy}
        />
        <button
          className="add-time"
          type="button"
          disabled={busy}
          onClick={() => setText([text.trim(), reference(time)].filter(Boolean).join(', '))}
        >
          <Clock3 size={16} /> Add current frame · {timecode(time, true)}
        </button>
        {error && (
          <p role="alert" className="warning">
            {error}
          </p>
        )}
        {busy && <p role="status">Matching tracked faces across this video…</p>}
        <div className="focus-actions">
          <button type="button" onClick={focus ? clear : close}>
            {focus ? 'Clear focus' : 'Cancel'}
          </button>
          <button className="analyse" disabled={busy} type="submit">
            {busy ? 'Matching…' : 'Apply focus'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}

export function FocusBar({
  control,
  data,
  current,
  jump,
}: {
  control: Controller
  data: Analysis
  current: number
  jump: (t: number) => void
}) {
  const { focus, clear, skip, setSkip, busy, edit } = control
  if (!focus)
    return busy ? (
      <div className="scope-chip" role="status">
        <UserRoundSearch size={16} className="mint" />
        Matching tracked faces…<button onClick={clear}>Cancel</button>
      </div>
    ) : null
  const ranges = focus.ranges
  const { frames } = data.signals
  const index = ranges.findIndex(([a, b]) => a <= current && current < b)
  const next = ranges.findIndex(([a]) => a > current)
  const previous = index < 0 ? (next < 0 ? ranges.length - 1 : next - 1) : index - 1
  const go = (n: number) => jump(frames[ranges[n][0]][0] + 0.0001)
  return (
    <div className="scope-chip focus-bar">
      <UserRoundSearch size={16} className="mint" />
      <button onClick={edit} title="Edit focus">
        Focus <span className="number">{focus.examples.map((t) => timecode(t)).join(', ')}</span>
      </button>
      <div className="appearances">
        <button aria-label="Previous appearance" disabled={previous < 0} onClick={() => go(previous)}>
          <ChevronLeft size={17} />
        </button>
        <span>{index >= 0 ? index + 1 + ' of ' + ranges.length : ranges.length + ' matches'}</span>
        <button aria-label="Next appearance" disabled={next < 0} onClick={() => go(next)}>
          <ChevronRight size={17} />
        </button>
      </div>
      <label>
        <input type="checkbox" checked={skip} onChange={(e) => setSkip(e.target.checked)} />
        Skip others
      </label>
      <button onClick={clear} aria-label="Clear focus" title="Clear focus">
        <X size={16} />
      </button>
    </div>
  )
}
