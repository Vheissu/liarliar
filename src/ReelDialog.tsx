import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Download, RectangleHorizontal, RectangleVertical } from 'lucide-react'
import { Dialog } from './Dialogs'
import { timecode, urlFor, type Report } from './model'
import { fps, type Highlight } from './reel'
import './reel.css'

function ClipTrace({ clip }: { clip: Highlight }) {
  const peak = clip.scores[Math.round((clip.peak - clip.start) * fps)]
  const colour = peak >= 70 ? '#ff8574' : peak >= 35 ? '#ffc06b' : '#76f4bf'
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
      <strong className="number">{peak}</strong>
    </span>
  )
}

export function ReelDialog({
  clips,
  report,
  close,
}: {
  clips: Highlight[]
  report: Report
  close: () => void
}) {
  const [chosen, choose] = useState(() => clips.map((_, i) => i < 3))
  const selection = clips.filter((_, i) => chosen[i])
  const length = selection.reduce((total, c) => total + c.scores.length, 0) / fps
  const [vertical, setVertical] = useState(false)
  const [separate, setSeparate] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState('')
  const controller = useRef<AbortController | null>(null)
  const stem = 'liar-liar-' + (report.videoId || report.id) + '-highlights'
  const filename = stem + (vertical ? '-9x16' : '') + (separate ? '.zip' : '.mp4')
  const allSelected = selection.length === clips.length
  const clipCount = selection.length + (selection.length === 1 ? ' clip' : ' clips')
  const missing = selection.some(
    (c) => !report.transcript.some((s) => s.start < c.start + c.scores.length / fps && s.end > c.start),
  )
  useEffect(() => () => controller.current?.abort(), [])
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview)
    },
    [preview],
  )

  async function download() {
    const request = new AbortController()
    controller.current = request
    setBusy(true)
    setError('')
    try {
      const params = new URLSearchParams({ vertical: String(vertical), separate: String(separate) })
      const response = await fetch(urlFor(report.id, 'reel') + '?' + params, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Liar-Liar': '1' },
        body: JSON.stringify(selection),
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
    <Dialog title="Highlight reel" className="reel" close={close}>
      {preview ? (
        <>
          {separate ? (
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
              aria-label="Highlight reel preview"
            />
          )}
          <div className="reel-footer">
            <button onClick={() => setPreview('')}>
              <ArrowLeft size={16} />
              Edit clips
            </button>
            <a className="analyse" download={filename} href={preview}>
              <Download size={16} />
              Save again
            </a>
          </div>
        </>
      ) : !clips.length ? (
        <p>No clips to export. Try a longer selection or clear focus.</p>
      ) : (
        <>
          <fieldset disabled={busy} className="reel-format" aria-label="Video format">
            <label>
              <input type="radio" name="format" checked={!vertical} onChange={() => setVertical(false)} />
              <RectangleHorizontal size={20} aria-hidden="true" /> Original
            </label>
            <label>
              <input type="radio" name="format" checked={vertical} onChange={() => setVertical(true)} />
              <RectangleVertical size={20} aria-hidden="true" /> Vertical 9:16
            </label>
          </fieldset>
          <p className="reel-description">
            {vertical
              ? '1080 × 1920 · Follows the tracked face for TikTok, Reels and Shorts.'
              : 'Keeps the original framing with tracking overlays and live scores.'}
          </p>
          <div className="reel-selection">
            <span>
              {clipCount} · {length.toFixed(1)}s
            </span>
            <button disabled={busy} onClick={() => choose(clips.map(() => !allSelected))}>
              {allSelected ? 'Clear all' : 'Select all'}
            </button>
          </div>
          <fieldset disabled={busy} className="reel-clips" aria-label="Clips">
            {clips.map((clip, i) => (
              <label key={clip.peak}>
                <input
                  type="checkbox"
                  checked={chosen[i]}
                  onChange={() => choose(chosen.map((v, k) => (k === i ? !v : v)))}
                />
                <span className="reel-label">
                  <span className="number">
                    {timecode(clip.peak, true)} <small>{(clip.scores.length / fps).toFixed(1)}s</small>
                  </span>
                  {clip.title}
                </span>
                <ClipTrace clip={clip} />
              </label>
            ))}
          </fieldset>
          {missing && (
            <p className="reel-note">
              No transcript for {report.transcript.length ? 'some selected clips' : 'this video'}. Those
              parts will have no captions.
            </p>
          )}
          {error && <p role="alert">{error}</p>}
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
                    onChange={(e) => setSeparate(e.target.checked)}
                  />
                  Separate MP4s in a ZIP
                </label>
                <button className="analyse" disabled={!selection.length} onClick={download}>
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
