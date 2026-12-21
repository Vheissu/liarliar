import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Minus, Pause, Play, Plus, RotateCcw } from 'lucide-react'
import { excerpt, parseTimes } from './behaviour'
import { timecode, urlFor, type Report } from './model'
import { adjacentLine, clipEnd, editBounds, fps, type Edge, type Highlight } from './reel'

interface EditorProps {
  clip: Highlight
  original?: Highlight
  remove: () => void
  rename: (title: string) => void
  report: Report
  vertical: boolean
  change: (edge: Edge, time: number) => Highlight
  reset: () => void
  back: () => void
  preview: () => void
  saving: boolean
  busy: boolean
  error: string
  cancel: () => void
}

function parseCut(text: string) {
  try {
    const times = parseTimes(text)
    if (times.length === 1) return times[0]
  } catch {
    // An incomplete time is normal while typing.
  }
}

export function ClipEditor({
  clip,
  original,
  remove,
  rename,
  report,
  vertical,
  change,
  reset,
  back,
  preview,
  busy,
  saving,
  error,
  cancel,
}: EditorProps) {
  const video = useRef<HTMLVideoElement>(null)
  const [playing, setPlaying] = useState(false)
  const [cursor, seek] = useState(clip.start)
  const [draft, setDraft] = useState<{ edge: Edge; text: string } | null>(null)
  const [confirm, setConfirm] = useState(false)
  const [playError, setPlayError] = useState(false)
  const hasScore = clip.scores.some((score) => score >= 0)
  const end = clipEnd(clip)
  const length = clip.scores.length / fps
  const caption = excerpt(
    report.transcript,
    Math.min(end - 1 / fps, Math.max(clip.start + 1 / fps, cursor)),
  )
  const typedTime = draft && parseCut(draft.text)
  const bounds = draft && editBounds(clip, report.duration, draft.edge)
  const invalid =
    bounds && (typedTime == null || typedTime < bounds.min - 1 / fps || typedTime > bounds.max + 1 / fps)

  function jump(time: number) {
    const player = video.current!
    player.pause()
    player.currentTime = time
    seek(time)
  }

  function adjust(edge: Edge, time: number) {
    setDraft(null)
    const next = change(edge, time)
    jump(edge === 'start' ? next.start : Math.max(next.start, clipEnd(next) - 2))
  }

  function toggle() {
    const player = video.current!
    if (!player.paused) return player.pause()
    if (player.currentTime >= end - 1 / fps - 0.00001 || player.currentTime < clip.start)
      player.currentTime = clip.start
    player.play().catch((e) => {
      if (e.name !== 'AbortError') setPlayError(true)
    })
  }

  useEffect(() => {
    if (!playing) return
    const player = video.current!
    let id = 0
    function tick() {
      if (player.currentTime >= end) {
        player.pause()
        player.currentTime = end - 1 / fps
        seek(end)
        return
      }
      seek(player.currentTime)
      id = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(id)
  }, [playing, end])

  return (
    <>
      <div className="cut-meta">
        <span>
          {saving ? 'Saving…' : 'Source'} ·{' '}
          {hasScore ? (
            <>
              Peak <strong className="number">{timecode(clip.peak, true)}</strong>
            </>
          ) : (
            'Unscored'
          )}
        </span>
        {original ? (
          <button
            disabled={busy || (clip === original && !draft)}
            onClick={() => {
              setDraft(null)
              reset()
              jump(original.start)
            }}
          >
            <RotateCcw size={14} />
            Reset
          </button>
        ) : confirm ? (
          <div className="confirm">
            <button disabled={busy} onClick={() => setConfirm(false)}>
              Keep
            </button>
            <button disabled={busy} onClick={remove}>
              Delete
            </button>
          </div>
        ) : (
          <button disabled={busy} onClick={() => setConfirm(true)}>
            Remove
          </button>
        )}
      </div>
      <div className="cut-source">
        <video
          ref={video}
          playsInline
          preload="auto"
          aria-label="Source footage"
          src={urlFor(report.id, 'video.mp4')}
          onLoadedMetadata={() => jump(clip.start)}
          onClick={() => {
            if (!busy) toggle()
          }}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onTimeUpdate={(e) => {
            // Animation frames pause when the tab is hidden.
            if (!e.currentTarget.paused && e.currentTarget.currentTime >= end) jump(end - 1 / fps)
          }}
          onError={() => setPlayError(true)}
        />
        {caption && <span>{caption}</span>}
      </div>
      <div className="cut-transport">
        <button
          disabled={busy || playError}
          onClick={toggle}
          aria-label={playing ? 'Pause source' : 'Play selection'}
        >
          {playing ? <Pause size={18} /> : <Play size={18} fill="currentColor" />}
        </button>
        <span className="number">{timecode(cursor, true)}</span>
        <div className="cut-scrub">
          <input
            type="range"
            aria-label="Scrub clip"
            min={clip.start}
            max={end}
            step={1 / fps}
            disabled={busy}
            value={cursor}
            aria-valuetext={timecode(cursor, true)}
            onChange={(e) => jump(Math.min(end - 1 / fps, e.target.valueAsNumber))}
          />
          {hasScore && <i style={{ left: ((clip.peak - clip.start) / length) * 100 + '%' }} />}
        </div>
        <span className="number">{length.toFixed(2)}s</span>
      </div>
      <fieldset className="cut-controls" disabled={busy}>
        {(['start', 'end'] as const).map((edge) => {
          const label = edge === 'start' ? 'Start' : 'End'
          const value = edge === 'start' ? clip.start : end
          const { min, max } = editBounds(clip, report.duration, edge)
          const line = adjacentLine(clip, report.transcript, edge)
          const limit = edge === 'start' ? value <= min + 0.00001 : value >= max - 0.00001
          return (
            <div key={edge}>
              <label htmlFor={'cut-' + edge}>{label}</label>
              <div className="cut-time">
                <button
                  aria-label={label + ' one second earlier'}
                  disabled={value <= min + 0.00001}
                  onClick={() => adjust(edge, value - 1)}
                >
                  <Minus size={16} />
                </button>
                <input
                  id={'cut-' + edge}
                  className="number"
                  type="text"
                  autoComplete="off"
                  value={draft?.edge === edge ? draft.text : timecode(value, true)}
                  aria-invalid={draft?.edge === edge && !!invalid}
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => setDraft({ edge, text: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur()
                    if (e.key === 'Escape') {
                      e.preventDefault()
                      setDraft(null)
                    }
                  }}
                  onBlur={() => {
                    if (draft?.edge === edge && !invalid && typedTime != null) adjust(edge, typedTime)
                  }}
                />
                <button
                  aria-label={label + ' one second later'}
                  disabled={value >= max - 0.00001}
                  onClick={() => adjust(edge, value + 1)}
                >
                  <Plus size={16} />
                </button>
              </div>
              {line && (
                <button
                  className="cut-line"
                  disabled={limit}
                  title={line.text}
                  onClick={() => adjust(edge, line.time)}
                >
                  <span>
                    <Plus size={14} />
                    {edge === 'start' ? 'Previous line' : 'Next line'}
                  </span>
                  <small>{line.text}</small>
                </button>
              )}
            </div>
          )
        })}
      </fieldset>
      {clip.customId && (
        <label className="highlight-name">
          Clip title
          <input
            disabled={busy}
            defaultValue={clip.title}
            maxLength={80}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
            onBlur={(e) => {
              const value = e.target.value.trim() || 'Custom highlight'
              e.target.value = value
              if (value !== clip.title) rename(value)
            }}
          />
        </label>
      )}
      {invalid && (
        <p role="alert">
          Enter a time between {timecode(bounds.min, true)} and {timecode(bounds.max, true)}.
        </p>
      )}
      {playError && <p role="alert">Couldn’t play the source. Try the rendered preview.</p>}
      {error && <p role="alert">{error}</p>}
      <div className="reel-footer">
        {busy ? (
          <>
            <span role="status">Rendering preview…</span>
            <button onClick={cancel}>Cancel</button>
          </>
        ) : (
          <>
            <button disabled={!!invalid} onClick={back}>
              <ArrowLeft size={16} />
              All clips
            </button>
            <button
              className="analyse"
              disabled={!!invalid}
              onClick={() => {
                video.current?.pause()
                preview()
              }}
            >
              <Play size={16} />
              {vertical ? 'Preview 9:16' : 'Preview MP4'}
            </button>
          </>
        )}
      </div>
      {busy && <progress aria-label="Rendering preview" />}
    </>
  )
}
