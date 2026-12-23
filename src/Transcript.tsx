import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import { atTime } from './frames'
import { timecode, type Frame, type Segment } from './model'
import type { Risk } from './risk'
import { riskColour } from './Roll'
import { groups } from './TellReview'
import type { Tell } from './tells'
import './transcript.css'

type Line = Segment & { i: number; tells: Tell[]; peak: number }

// Put each tell on the line being spoken when it happened.
function annotate(transcript: Segment[], tells: Tell[], frames: Frame[], risk: Risk): Line[] {
  const lines = transcript.map((s, i) => {
    let peak = -1
    for (let n = atTime(frames, s.start); n < frames.length && frames[n][0] < s.end; n++)
      peak = Math.max(peak, risk.scores[n])
    return { ...s, i, tells: [] as Tell[], peak }
  })
  let at = 0
  for (const tell of tells) {
    if (tell.segment != null) {
      lines.find((l) => l.start === tell.segment)?.tells.push(tell)
      continue
    }
    while (at + 1 < lines.length && lines[at + 1].start <= tell.at) at++
    // A tell between two lines belongs to neither.
    if (lines[at] && tell.at >= lines[at].start - 0.2 && tell.at <= lines[at].end + 0.4)
      lines[at].tells.push(tell)
  }
  return lines
}

// Mark every phrase that set off a word tell, and what someone searched for.
function Marked({ text, phrases }: { text: string; phrases: string[] }) {
  const lower = text.toLowerCase()
  const spans = phrases
    .map((p) => ({ from: lower.indexOf(p.toLowerCase()), length: p.length }))
    .filter((s) => s.from >= 0 && s.length)
    .sort((a, b) => a.from - b.from)
  const parts = []
  let last = 0
  for (const { from, length } of spans) {
    if (from < last) continue
    parts.push(text.slice(last, from), <mark key={from}>{text.slice(from, from + length)}</mark>)
    last = from + length
  }
  return (
    <>
      {parts}
      {text.slice(last)}
    </>
  )
}

export const Transcript = memo(function Transcript({
  transcript,
  tells,
  frames,
  risk,
  time,
  seek,
  inspect,
}: {
  transcript: Segment[]
  tells: Tell[]
  frames: Frame[]
  risk: Risk
  // The start of the line being spoken, or -1.
  time: number
  seek: (t: number) => void
  inspect: (tell: Tell) => void
}) {
  const [query, setQuery] = useState('')
  const [flagged, setFlagged] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const lines = useMemo(() => annotate(transcript, tells, frames, risk), [transcript, tells, frames, risk])
  const wanted = query.trim().toLowerCase()
  const visible = useMemo(
    () => lines.filter((l) => (!flagged || l.tells.length) && l.text.toLowerCase().includes(wanted)),
    [lines, flagged, wanted],
  )
  const active = transcript.findIndex((s) => s.start === time)
  useEffect(() => {
    const el = list.current
    const row = el?.querySelector<HTMLElement>('[aria-current=true]')
    if (!el || !row || wanted) return
    if (row.offsetTop < el.scrollTop || row.offsetTop + row.offsetHeight > el.scrollTop + el.clientHeight)
      el.scrollTop = Math.max(0, row.offsetTop - el.clientHeight / 3)
  }, [active, wanted, flagged])
  if (!transcript.length) return <p className="quiet">There’s no transcript for this video.</p>
  const marked = lines.filter((l) => l.tells.length).length
  return (
    <>
      <div className="lines-head">
        <div className="search">
          <Search size={16} />
          <input
            placeholder="Find in transcript"
            aria-label="Find in transcript"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {wanted && (
            <>
              <span className="number" role="status">
                {visible.length}
              </span>
              <button onClick={() => setQuery('')} aria-label="Clear search">
                <X size={15} />
              </button>
            </>
          )}
        </div>
        <div className="segments" role="group" aria-label="Lines to show">
          <button aria-pressed={!flagged} onClick={() => setFlagged(false)}>
            Every line
          </button>
          <button aria-pressed={flagged} onClick={() => setFlagged(true)}>
            With tells <span className="number">{marked}</span>
          </button>
        </div>
      </div>
      <div ref={list} className="transcript">
        {!visible.length && (
          <p className="quiet">{flagged ? 'No matches on the lines with tells.' : 'No matches.'}</p>
        )}
        {visible.map((l) => (
          <div key={l.i} className="line" aria-current={l.i === active}>
            <button onClick={() => seek(l.start)}>
              <span className="jump">{timecode(l.start)}</span>
              <i
                style={{ background: l.peak >= 35 ? riskColour(l.peak) : undefined }}
                title={l.peak >= 35 ? 'Lie risk reaches ' + l.peak : undefined}
              />
              <span>
                <Marked
                  text={l.text}
                  phrases={[
                    ...(wanted ? [wanted] : []),
                    ...l.tells.flatMap((t) => t.phrase ?? t.word ?? []),
                  ]}
                />
              </span>
            </button>
            {l.tells.length > 0 && (
              <span className="line-tells">
                {l.tells.map((t) => {
                  const { icon: Icon, ink } = groups[t.group]
                  return (
                    <button
                      key={t.kind + t.at}
                      title={t.title}
                      aria-label={t.title + ' at ' + timecode(t.at)}
                      onClick={() => inspect(t)}
                    >
                      <Icon size={15} color={ink} />
                    </button>
                  )
                })}
              </span>
            )}
          </div>
        ))}
      </div>
    </>
  )
})
