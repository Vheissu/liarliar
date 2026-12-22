import { useEffect, useState } from 'react'
import { Check, Clapperboard, Copy, Play, ScanText } from 'lucide-react'
import { passage, type Passage } from './contradictions'
import { discoveryClips, type Discovery, type Finding, type ViralMoment } from './discovery'
import { fetchData, timecode, urlFor, type Report, type Segment } from './model'
import type { CustomClip } from './reel'
import './discovery.css'

type Props = {
  visible: boolean
  report: Report
  saved?: CustomClip[]
  makeShort: (items: CustomClip[]) => void
  play: (segment: Segment) => void
}
type Status = { result: Discovery | null; available: boolean; scanning: boolean }

function HookScore({ item }: { item: ViralMoment }) {
  return (
    <div className="hook-score">
      <div>
        <strong className="number">{item.score}</strong> / 100 · Hook score
      </div>
      {Object.entries(item.scores).map(([name, n]) => (
        <div key={name}>
          <span>{name}</span>
          <meter min={0} max={25} value={n} aria-label={name} />
          <span className="number">{n}</span>
        </div>
      ))}
    </div>
  )
}

function FindingRow({ item, report, saved, makeShort, play }: Omit<Props, 'visible'> & { item: Finding }) {
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const isAnswer = 'question' in item
  const span = isAnswer ? { first: item.question.first, last: item.reply.last } : item.passage
  const full = passage(report.transcript, span)
  const duration = full.end - full.start
  const clips = discoveryClips(report, item)
  const existing = clips.map((c) => saved?.find((s) => s.id === c.id))
  const added = clips.length > 0 && existing.every(Boolean)
  async function copy() {
    const source = report.videoId
      ? 'https://youtu.be/' + report.videoId + '?t=' + Math.floor(full.start)
      : report.title + ' · ' + timecode(full.start)
    try {
      await navigator.clipboard.writeText([existing[0]?.title ?? item.hook, '', source].join('\n'))
      setError('')
      setCopied(true)
    } catch {
      setError('Allow clipboard access to copy the caption.')
    }
  }
  function quote(label: string, range: Passage) {
    const s = passage(report.transcript, range)
    return (
      <button onClick={() => play(s)}>
        <span>
          <Play size={13} fill="currentColor" />
          {label}
          <strong className="number">{timecode(s.start, true)}</strong>
        </span>
        <q>{s.text}</q>
      </button>
    )
  }
  return (
    <article className={isAnswer ? 'dodge-row' : 'viral-row'}>
      {!isAnswer && <HookScore item={item} />}
      <div className="discovery-copy">
        <div className="finding-meta">
          <strong>{item.category}</strong>
          <button
            onClick={() => play(full)}
            aria-label={'Play ' + (isAnswer ? 'exchange' : 'moment') + ' at ' + timecode(full.start, true)}
          >
            <Play size={13} fill="currentColor" />
            <span className="number">{timecode(full.start, true)}</span>
          </button>
          <span>{duration.toFixed(1)}s</span>
        </div>
        <h3>{item.hook}</h3>
        {isAnswer ? (
          <>
            <p>
              <b>Left open</b> {item.missing}
            </p>
            <p>
              <b>Addressed</b> {item.context}
            </p>
          </>
        ) : (
          <>
            <p>{item.reason}</p>
            <details>
              <summary>Transcript</summary>
              <q>{full.text}</q>
            </details>
          </>
        )}
      </div>
      <div>
        {isAnswer && (
          <div className="quote-pair">
            {quote('Question', item.question)}
            {quote('Reply', item.reply)}
          </div>
        )}
        <div className="comparison-actions">
          <button onClick={copy}>
            {copied ? <Check size={15} /> : <Copy size={15} />}
            {copied ? 'Copied' : 'Copy caption'}
          </button>
          <button className="make-short" disabled={!clips.length} onClick={() => makeShort(clips)}>
            <Clapperboard size={17} />
            {added ? 'Open Short' : 'Make Short'}
          </button>
        </div>
        {!clips.length && <p role="alert">This excerpt falls outside the video timing.</p>}
        {error && <p role="alert">{error}</p>}
      </div>
    </article>
  )
}

export function DiscoveryReview({ visible, report, ...actions }: Props) {
  const [status, setStatus] = useState<Status | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [dodges, showDodges] = useState(false)
  const [byTime, chronological] = useState(false)
  const url = urlFor(report.id, 'discovery')
  const found = status?.result
  useEffect(() => {
    if (!visible || found || !report.transcript.length || busy) return
    const request = new AbortController()
    let timer: number | undefined
    async function load() {
      try {
        const data = await fetchData<Status>(url, { signal: request.signal })
        if (request.signal.aborted) return
        setStatus(data)
        if (data.scanning && !data.result) timer = window.setTimeout(load, 2000)
      } catch (e) {
        if (!request.signal.aborted) setError((e as Error).message)
      }
    }
    void load()
    return () => {
      request.abort()
      clearTimeout(timer)
    }
  }, [url, visible, found, report.transcript, busy])
  async function scan() {
    setBusy(true)
    setError('')
    try {
      const result = await fetchData<Discovery>(url, { method: 'POST', headers: { 'X-Liar-Liar': '1' } })
      setStatus({ result, available: true, scanning: false })
      showDodges(!result.moments.length && !!result.dodges.length)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  if (!visible) return null
  if (!report.transcript.length)
    return <p className="quiet">This analysis needs a transcript to find Shorts.</p>
  const working = busy || status?.scanning
  if (!found)
    return (
      <div className="contradictions discovery">
        <div className="comparison-tools">
          <p>
            Find viral moments and possible question dodges in one transcript scan. Results save with this
            analysis.
          </p>
          <button
            className="make-short"
            disabled={working || status?.available === false || (!status && !error)}
            onClick={scan}
          >
            <ScanText size={17} />
            {working ? 'Scanning…' : 'Scan transcript'}
          </button>
        </div>
        {working && <progress aria-label="Finding Shorts" />}
        {status?.available === false && <p className="quiet">Add an OpenAI key to scan this transcript.</p>}
        {error && <p role="alert">{error}</p>}
      </div>
    )
  const list: Finding[] = dodges ? [...found.dodges] : [...found.moments]
  const first = (entry: Finding) => ('question' in entry ? entry.question.first : entry.passage.first)
  if (byTime) list.sort((a, b) => first(a) - first(b))
  return (
    <div className="contradictions discovery">
      <div className="discovery-bar">
        <div role="group" aria-label="Shorts">
          <button aria-pressed={!dodges} onClick={() => showDodges(false)}>
            Viral moments <span className="number">{found.moments.length}</span>
          </button>
          <button aria-pressed={dodges} onClick={() => showDodges(true)}>
            Question dodges <span className="number">{found.dodges.length}</span>
          </button>
        </div>
        {list.length > 1 && (
          <select
            aria-label="Sort Shorts"
            value={byTime ? 'time' : 'rank'}
            onChange={(e) => chronological(e.target.value === 'time')}
          >
            <option value="rank">{dodges ? 'Best matches' : 'Hook score'}</option>
            <option value="time">Video order</option>
          </select>
        )}
      </div>
      <p>
        {dodges
          ? 'Possible gaps in the answer. Play the full exchange or listen to each side separately.'
          : 'Hook score rates the opening, clarity, surprise and payoff out of 25 each.'}{' '}
        Make Short saves a vertical cut with this analysis.
      </p>
      {!list.length && (
        <p className="quiet">
          {dodges ? 'No unanswered questions stood out.' : 'No standalone moments stood out.'}
        </p>
      )}
      {list.map((item) => (
        <FindingRow key={(dodges ? 'q' : 'm') + first(item)} item={item} report={report} {...actions} />
      ))}
    </div>
  )
}
