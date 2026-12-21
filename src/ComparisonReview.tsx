import { useEffect, useState } from 'react'
import { ArrowRight, Clapperboard, Copy, Play, Search, ScanText, X } from 'lucide-react'
import { comparisonClips, passage, type Comparison } from './contradictions'
import { fetchData, timecode, urlFor, type Report, type Segment } from './model'
import type { CustomClip } from './reel'
import './contradictions.css'

type Pair = Pick<Comparison, 'earlier' | 'later' | 'hook'>
type Props = {
  report: Report
  visible: boolean
  play: (segment: Segment) => void
  makeShort: (items: CustomClip[]) => void
}
type Scan = { available: boolean; pairs: Comparison[] | null }

function Quotes({
  pair,
  report,
  play,
  makeShort,
}: Pick<Props, 'report' | 'play' | 'makeShort'> & { pair: Pair }) {
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const parts = [passage(report.transcript, pair.earlier), passage(report.transcript, pair.later)]
  async function copy() {
    const links = parts.map((s, i) => {
      const url = report.videoId ? ' https://youtu.be/' + report.videoId + '?t=' + Math.floor(s.start) : ''
      return (i ? 'Later' : 'Earlier') + ' · ' + timecode(s.start) + url
    })
    try {
      await navigator.clipboard.writeText([pair.hook, '', ...links, '', report.title].join('\n'))
      setCopied(true)
      setError('')
    } catch {
      setError('Allow clipboard access to copy the caption.')
    }
  }
  return (
    <>
      <div className="quote-pair">
        {parts.map((s, i) => (
          <button key={i} onClick={() => play(s)}>
            <span>
              <Play size={13} fill="currentColor" />
              {i ? 'Later' : 'Earlier'} <strong className="number">{timecode(s.start, true)}</strong>
            </span>
            <q>{s.text}</q>
          </button>
        ))}
      </div>
      <div className="comparison-actions">
        <button onClick={copy}>
          <Copy size={15} />
          {copied ? 'Copied' : 'Copy caption'}
        </button>
        <button
          className="make-short"
          onClick={() => {
            try {
              makeShort(comparisonClips(report, pair))
            } catch (e) {
              setError((e as Error).message)
            }
          }}
        >
          <Clapperboard size={17} />
          Make Short <ArrowRight size={15} />
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </>
  )
}

function PickQuotes({ report, play, makeShort }: Omit<Props, 'visible'>) {
  const [selected, select] = useState<number[]>([])
  const [query, search] = useState('')
  const [a, b] = selected
  return (
    <div className="pick-quotes">
      {selected.length === 2 ? (
        <Quotes
          key={a + '-' + b}
          report={report}
          play={play}
          makeShort={makeShort}
          pair={{
            earlier: { first: a, last: a },
            later: { first: b, last: b },
            hook: 'Do these statements line up?',
          }}
        />
      ) : (
        <>
          <div className="search">
            <Search size={16} />
            <input
              value={query}
              onChange={(e) => search(e.target.value)}
              aria-label="Search for quotes"
              placeholder="Find a line in the transcript"
            />
          </div>
          {a != null && (
            <button className="picked-line" onClick={() => select([])}>
              <span className="number">{timecode(report.transcript[a].start)}</span>
              {report.transcript[a].text}
              <X size={16} />
            </button>
          )}
          <div className="transcript">
            {report.transcript.map(
              (s, i) =>
                i !== a &&
                s.text.toLowerCase().includes(query.trim().toLowerCase()) && (
                  <button
                    key={i}
                    onClick={() => {
                      select([...selected, i].sort((x, y) => x - y))
                      search('')
                    }}
                  >
                    <span className="jump">{timecode(s.start)}</span>
                    <span>{s.text}</span>
                  </button>
                ),
            )}
          </div>
        </>
      )}
      {selected.length === 2 && (
        <button className="pick-again" onClick={() => select([])}>
          Choose different lines
        </button>
      )}
    </div>
  )
}

export function Contradictions({ report, visible, play, makeShort }: Props) {
  const [scan, setScan] = useState<Scan | null>(null)
  const [busy, setBusy] = useState(false)
  const [manual, setManual] = useState(false)
  const [error, setError] = useState('')
  const url = urlFor(report.id, 'contradictions')
  useEffect(() => {
    if (!visible || scan || report.transcript.length < 2) return
    const request = new AbortController()
    fetchData<Scan>(url, { signal: request.signal })
      .then(setScan)
      .catch((e) => {
        if (!request.signal.aborted) setError(e.message)
      })
    return () => request.abort()
  }, [visible, url, scan, report])
  async function analyse() {
    setBusy(true)
    setError('')
    try {
      const result = await fetchData<{ pairs: Comparison[] }>(url, {
        method: 'POST',
        headers: { 'X-Liar-Liar': '1' },
      })
      setScan({ available: true, pairs: result.pairs })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  if (!visible) return null
  if (report.transcript.length < 2)
    return <p className="quiet">This video needs at least two transcript lines to compare.</p>
  const pairs = scan?.pairs
  return (
    <div className="contradictions">
      <div className="comparison-tools">
        <p>
          {manual
            ? 'Choose two lines to make a Short.'
            : pairs?.length
              ? 'Play either quote to check the context. Make Short saves both clips and selects them for a vertical reel.'
              : 'Compare statements across the full transcript for conflicts and changes of position.'}
        </p>
        <button onClick={() => setManual(!manual)}>{manual ? 'Back to scan' : 'Pick two quotes'}</button>
        {!manual && !pairs && scan?.available !== false && (
          <button disabled={busy || (!scan && !error)} onClick={analyse} className="make-short">
            <ScanText size={17} />
            {busy ? 'Scanning…' : 'Scan transcript'}
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {manual ? (
        <PickQuotes {...{ report, play, makeShort }} />
      ) : (
        <>
          {busy && <progress aria-label="Comparing transcript passages" />}
          {!pairs && scan?.available === false && (
            <p className="quiet">Add an OpenAI key to scan, or pick two quotes yourself.</p>
          )}
          {pairs?.length === 0 && (
            <p className="quiet">No conflicting statements stood out. You can still pick two quotes.</p>
          )}
          {pairs?.map((pair) => (
            <article key={pair.earlier.first}>
              <div className="comparison-summary">
                <div>
                  <strong>{pair.kind}</strong>
                  <span>{pair.matched ? 'Same speaker label' : 'Speaker unconfirmed'}</span>
                </div>
                <h3>{pair.hook}</h3>
                <p>{pair.explanation}</p>
                <p>
                  <b>Context</b> {pair.context}
                </p>
              </div>
              <div>
                <Quotes {...{ report, pair, play, makeShort }} />
              </div>
            </article>
          ))}
        </>
      )}
    </div>
  )
}
