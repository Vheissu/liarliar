import { useRef, useState, type FormEvent } from 'react'
import { ArrowLeft, Plus } from 'lucide-react'
import { parseTimes } from './behaviour'
import { timecode, urlFor, type Report } from './model'
import { customRange, fps, type CustomClip } from './reel'

export function NewHighlight({
  report,
  playhead,
  add,
  back,
}: {
  report: Report
  playhead: number
  add: (item: CustomClip) => void
  back: () => void
}) {
  const video = useRef<HTMLVideoElement>(null)
  const last = Math.floor(report.duration * fps + 1e-6) / fps
  const from = Math.max(0, Math.min(playhead, last - 1))
  const [name, setName] = useState('')
  const [start, setStart] = useState(timecode(from, true))
  const [end, setEnd] = useState(timecode(Math.min(from + 10, last), true))
  const [error, setError] = useState('')

  function submit(event: FormEvent) {
    event.preventDefault()
    try {
      if (!start.trim() || !end.trim() || /[\s,;]/.test(start.trim() + end.trim()))
        throw new Error('Enter one start and one end time.')
      const [a] = parseTimes(start)
      const [b] = parseTimes(end)
      const range = customRange(a, b, report.duration)
      add({ id: crypto.randomUUID(), title: name.trim() || 'Custom highlight', ...range, selected: true })
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <form className="new-highlight" onSubmit={submit} onChange={() => setError('')}>
      <video
        className="reel-preview"
        ref={video}
        aria-label="Full video"
        src={urlFor(report.id, 'video.mp4')}
        controls
        playsInline
        preload="metadata"
        onLoadedMetadata={(e) => {
          e.currentTarget.currentTime = from
        }}
      />
      <p>Mark the start and end below or type the times. Choose 1–60 seconds.</p>
      <div className="cut-controls">
        {(['Start', 'End'] as const).map((label) => {
          const set = label === 'Start' ? setStart : setEnd
          return (
            <div key={label}>
              <label htmlFor={'new-' + label}>{label}</label>
              <input
                className="number"
                id={'new-' + label}
                value={label === 'Start' ? start : end}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => set(e.target.value)}
              />
              <button
                type="button"
                className="cut-line"
                onClick={() => {
                  const player = video.current!
                  player.pause()
                  set(timecode(Math.min(player.currentTime, last), true))
                  setError('')
                }}
              >
                {label} here
              </button>
            </div>
          )
        })}
      </div>
      <label className="highlight-name">
        Clip title{' '}
        <input
          placeholder="Custom highlight"
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="reel-footer">
        <button type="button" onClick={back}>
          <ArrowLeft size={16} />
          All clips
        </button>
        <button className="analyse" type="submit">
          <Plus size={16} />
          Add highlight
        </button>
      </div>
    </form>
  )
}
