import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  Download,
  Play,
  Plus,
  RectangleHorizontal,
  RectangleVertical,
  Scissors,
} from 'lucide-react'
import { ClipEditor } from './ClipEditor'
import { SortableClips } from './SortableClips'
import { NewHighlight } from './NewHighlight'
import { Dialog } from './Dialogs'
import { timecode, urlFor, type Report } from './model'
import type { WindowSeconds } from './combinations'
import type { useReelEdits } from './useReelEdits'
import {
  clipEnd,
  fps,
  moveHighlight,
  reelEdits,
  type CustomClip,
  type ReelDraft,
  type Edge,
  type Highlight,
} from './reel'
import './reel.css'

function ClipTrace({ clip }: { clip: Highlight }) {
  const peak = clip.scores[Math.round((clip.peak - clip.start) * fps)]
  const colour = peak < 0 ? 'var(--muted)' : peak >= 70 ? '#ff8574' : peak >= 35 ? '#ffc06b' : '#76f4bf'
  let path = ''
  clip.scores.forEach((score, i) => {
    if (score >= 0) path += (i && clip.scores[i - 1] >= 0 ? 'L' : 'M') + i + ' ' + (100 - score)
  })
  return (
    <span className="reel-peak" style={{ color: colour }}>
      <svg aria-hidden="true" viewBox={'0 -4 ' + clip.scores.length + ' 108'} preserveAspectRatio="none">
        <path
          d={path}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <strong className="number">{peak < 0 ? '–' : peak}</strong>
    </span>
  )
}

function sameComparison(a: Highlight, b: Highlight) {
  return !!a.part && !!b.part && !!a.customId && a.customId.slice(0, -2) === b.customId?.slice(0, -2)
}

export function ReelDialog({
  initial,
  playhead,
  create,
  makeClip,
  draft,
  saved,
  seconds,
  trim,
  report,
  close,
}: {
  initial: Highlight[]
  playhead: number
  create: boolean
  makeClip: (item: CustomClip) => Highlight
  draft: ReelDraft
  saved: ReturnType<typeof useReelEdits>
  seconds: WindowSeconds
  trim: (clip: Highlight, edge: Edge, time: number) => Highlight
  report: Report
  close: () => void
}) {
  const [current, setCurrent] = useState(draft)
  const { clips, chosen, vertical, separate } = current
  function update(patch: Partial<ReelDraft>) {
    const next = { ...current, ...patch }
    setCurrent(next)
    saved.save(reelEdits(initial, next, seconds))
  }
  const [creating, setCreating] = useState(create)
  const [editing, edit] = useState<number | null>(null)
  const active = editing === null ? null : clips[editing]
  const original = active && !active.customId ? initial.find((c) => c.peak === active.peak) : undefined
  const selection = clips.filter((_, i) => chosen[i])
  const length = selection.reduce((total, c) => total + c.scores.length, 0) / fps
  const tooLong = selection.length > 20 || length > 300
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState('')
  const [previewOnly, setPreviewOnly] = useState(false)
  const comparison = selection.length === 2 && sameComparison(selection[0], selection[1])
  const short = comparison || (selection.length === 1 && selection[0].part === 'Moment')
  function dialogTitle() {
    if (creating) return 'New highlight'
    if (editing !== null) return (preview ? 'Preview clip ' : 'Edit clip ') + (editing + 1)
    if (!short || !vertical || separate) return 'Highlight reel'
    if (selection[0].part === 'Moment') return 'Viral Short'
    return selection.some((clip) => clip.part === 'Question') ? 'Question & reply' : 'Comparison Short'
  }
  const controller = useRef<AbortController | null>(null)
  const stem = 'liar-liar-' + (report.videoId || report.id) + '-highlights'
  const zip = separate && active === null
  const suffix = active
    ? '-' + timecode(active.customId ? active.start : active.peak, true).replaceAll(':', '-')
    : short
      ? '-' + selection[0].customId
      : ''
  const filename = stem + suffix + (vertical ? '-9x16' : '') + (zip ? '.zip' : '.mp4')
  const allSelected = clips.length > 0 && selection.length === clips.length
  const clipCount = selection.length + (selection.length === 1 ? ' clip' : ' clips')
  const missing = selection.some(
    (c) => !report.transcript.some((s) => s.start < clipEnd(c) && s.end > c.start),
  )
  useEffect(() => () => controller.current?.abort(), [])
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview)
    },
    [preview],
  )

  function updateClip(next: Highlight) {
    update({
      clips: clips.map((clip, i) => {
        if (i !== editing) return clip
        if (!original) return next
        return Math.abs(original.start - next.start) < 0.00001 &&
          original.scores.length === next.scores.length
          ? original
          : next
      }),
    })
    setError('')
    return next
  }

  async function render(onlyPreview = false) {
    setPreviewOnly(onlyPreview || !!active)
    const request = new AbortController()
    controller.current = request
    setBusy(true)
    setError('')
    try {
      const params = new URLSearchParams({ vertical: String(vertical), separate: String(zip) })
      const response = await fetch(urlFor(report.id, 'reel') + '?' + params, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Liar-Liar': '1' },
        body: JSON.stringify(active ? [active] : selection),
        signal: request.signal,
      })
      if (!response.ok) {
        const message = await response.json().catch(() => ({}))
        throw new Error(
          typeof message.detail === 'string' ? message.detail : 'Couldn’t create the highlight reel.',
        )
      }
      const blob = await response.blob()
      if (request.signal.aborted) return
      const url = URL.createObjectURL(blob)
      setPreview(url)
      if (active || onlyPreview) return
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      a.click()
    } catch (e) {
      if (!request.signal.aborted) setError(e instanceof Error ? e.message : 'Couldn’t download the video.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog title={dialogTitle()} className="reel" close={close}>
      {saved.status === 'failed' && (
        <p role="alert">
          Highlight edits haven’t saved. <button onClick={saved.retry}>Retry</button>
        </p>
      )}
      {saved.status === 'unavailable' && (
        <p role="alert">Couldn’t load highlight edits. Reload before making changes to save them.</p>
      )}
      {creating ? (
        <NewHighlight
          report={report}
          playhead={playhead}
          back={() => setCreating(false)}
          add={(item) => {
            const clip = makeClip(item)
            update({ clips: [clip, ...clips], chosen: [true, ...chosen] })
            setCreating(false)
            setError('')
            edit(0)
          }}
        />
      ) : preview ? (
        <>
          {zip ? (
            <p className="reel-ready" role="status">
              ZIP ready with {selection.length} {vertical ? 'vertical ' : ''}MP4{' '}
              {selection.length === 1 ? 'file' : 'files'}.
            </p>
          ) : (
            <video
              className={vertical ? 'reel-preview portrait' : 'reel-preview'}
              controls
              playsInline
              src={preview}
              aria-label={active ? 'Short preview' : 'Highlight reel preview'}
            />
          )}
          <div className="reel-footer">
            <button onClick={() => setPreview('')}>
              <ArrowLeft size={16} />
              {active ? 'Edit timing' : 'Edit clips'}
            </button>
            <a className="analyse" download={filename} href={preview}>
              <Download size={16} />
              {previewOnly ? 'Download MP4' : 'Save again'}
            </a>
          </div>
        </>
      ) : active && editing !== null ? (
        <ClipEditor
          saving={saved.status === 'saving'}
          clip={active}
          original={original}
          rename={(title) =>
            update({
              clips: clips.map((c) => (c === active || sameComparison(c, active) ? { ...c, title } : c)),
            })
          }
          remove={() => {
            update({
              clips: clips.filter((_, i) => i !== editing),
              chosen: chosen.filter((_, i) => i !== editing),
            })
            edit(null)
            setError('')
          }}
          report={report}
          vertical={vertical}
          change={(edge, time) => updateClip(trim(active, edge, time))}
          reset={() => original && updateClip(original)}
          back={() => {
            setError('')
            edit(null)
          }}
          preview={() => render(true)}
          busy={busy}
          error={error}
          cancel={() => controller.current?.abort()}
        />
      ) : (
        <>
          <fieldset disabled={busy} className="reel-format" aria-label="Video format">
            <label>
              <input
                type="radio"
                name="format"
                checked={!vertical}
                onChange={() => update({ vertical: false })}
              />
              <RectangleHorizontal size={20} aria-hidden="true" /> Original
            </label>
            <label>
              <input
                type="radio"
                name="format"
                checked={vertical}
                onChange={() => update({ vertical: true })}
              />
              <RectangleVertical size={20} aria-hidden="true" /> Vertical 9:16
            </label>
          </fieldset>
          <p className="reel-description">
            {vertical
              ? '1080 × 1920 · Follows the tracked face for TikTok, Reels and Shorts.'
              : 'Keeps the original framing with tracking overlays and live scores.'}
          </p>
          {short && vertical && (
            <label className="highlight-name comparison-hook">
              {selection.some((clip) => clip.part === 'Earlier') ? 'On-screen question' : 'On-screen hook'}
              <input
                key={selection[0].customId}
                disabled={busy}
                defaultValue={selection[0].title}
                maxLength={80}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur()
                }}
                onBlur={(e) => {
                  const title = e.target.value.trim() || selection[0].title
                  e.target.value = title
                  if (title !== selection[0].title)
                    update({ clips: clips.map((c) => (selection.includes(c) ? { ...c, title } : c)) })
                }}
              />
            </label>
          )}
          <div className="reel-add">
            <button disabled={busy || report.duration < 1} onClick={() => setCreating(true)}>
              <Plus size={16} />
              New highlight
            </button>
            <span className="number">From {timecode(playhead, true)}</span>
          </div>
          {!clips.length && <p>No suggested clips. Choose any part of the video to make your own.</p>}
          <div className="reel-selection">
            <span>
              {clipCount} · {length.toFixed(1)}s
              <span role="status">
                {saved.status === 'saving' ? ' · Saving…' : saved.status === 'saved' ? ' · Saved' : ''}
              </span>
            </span>
            <button
              disabled={busy || !clips.length}
              onClick={() => update({ chosen: clips.map(() => !allSelected) })}
            >
              {allSelected ? 'Clear all' : 'Select all'}
            </button>
          </div>
          <SortableClips
            clips={clips}
            busy={busy}
            move={(from, to) => update(moveHighlight(current, from, to))}
          >
            {(clip, i) => (
              <>
                <label>
                  <input
                    type="checkbox"
                    checked={chosen[i]}
                    onChange={() => update({ chosen: chosen.map((v, k) => (k === i ? !v : v)) })}
                  />
                  <span className="reel-label">
                    <span className="number">
                      {timecode(clip.customId ? clip.start : clip.peak, true)}{' '}
                      <small>{(clip.scores.length / fps).toFixed(1)}s</small>
                      {clip.customId ? (
                        <small>{clip.part ?? 'Custom'}</small>
                      ) : (
                        !initial.includes(clip) && <small>Edited</small>
                      )}
                    </span>
                    {clip.title}
                  </span>
                  <ClipTrace clip={clip} />
                </label>
                <button
                  className="reel-edit"
                  title="Edit timing and preview"
                  aria-label={'Edit and preview clip ' + (i + 1)}
                  onClick={() => {
                    setError('')
                    edit(i)
                  }}
                >
                  <Scissors size={15} />
                  Edit
                </button>
              </>
            )}
          </SortableClips>
          {tooLong && (
            <p className="reel-note">Select up to 20 clips totalling five minutes per download.</p>
          )}
          {missing && (
            <p className="reel-note">
              No transcript for {report.transcript.length ? 'some selected clips' : 'this video'}. Those
              parts will have no captions.
            </p>
          )}
          {error && <p role="alert">{error}</p>}
          {!busy && !separate && !!selection.length && !tooLong && (
            <button className="preview-reel" onClick={() => render(true)}>
              <Play size={15} />
              {short && vertical ? 'Preview Short' : 'Preview reel'}
            </button>
          )}
          <div className="reel-footer">
            {busy ? (
              <>
                <span role="status">{separate ? 'Preparing ZIP…' : 'Rendering MP4…'}</span>
                <button onClick={close}>Cancel</button>
              </>
            ) : (
              <>
                <label className="reel-separate">
                  <input
                    type="checkbox"
                    checked={separate}
                    onChange={(e) => update({ separate: e.target.checked })}
                  />
                  Separate MP4s in a ZIP
                </label>
                <button
                  className="analyse"
                  disabled={!selection.length || tooLong}
                  onClick={() => render()}
                >
                  <Download size={16} />
                  {separate ? 'Download ZIP' : 'Download MP4'}
                </button>
              </>
            )}
          </div>
          {busy && <progress aria-label="Rendering video" />}
        </>
      )}
    </Dialog>
  )
}
