import { memo, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight,
  ArrowRight,
  Search,
  CheckCircle2,
  CircleHelp,
  CircleX,
  CircleMinus,
  X,
  Play,
} from 'lucide-react'
import { timecode, tracks, formatValue, type Report, type Finding, type Check as Claim } from './model'

export const findings = {
  supported: { label: 'Supported', icon: CheckCircle2, colour: '#76efbc' },
  mixed: { label: 'Mixed', icon: CircleMinus, colour: '#ffc06f' },
  contradicted: { label: 'Contradicted', icon: CircleX, colour: '#ff8d85' },
  unresolved: { label: 'Unresolved', icon: CircleHelp, colour: '#b1bec7' },
}
import type { Cluster, Reading } from './behaviour'
import { ClusterList } from './Clusters'
const tabs = ['Key moments', 'Claim checks', 'Transcript', 'Clusters']
export const Review = memo(function Review({
  report,
  time,
  seek,
  tab,
  setTab,
  clusters,
  minimum,
  setMinimum,
  inspect,
}: {
  clusters: Cluster[]
  minimum: number
  setMinimum: (n: number) => void
  inspect: (reading: Reading) => void
  report: Report
  time: number
  seek: (t: number) => void
  tab: number
  setTab: (n: number) => void
}) {
  const { moments, transcript, checks } = report
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const section = useRef<HTMLDivElement>(null)
  const active = transcript.findIndex((s) => s.start <= time && time < s.end)
  const visible = useMemo(
    () =>
      transcript
        .map((item, i) => ({ ...item, i }))
        .filter((item) => item.text.toLowerCase().includes(query.toLowerCase())),
    [query, transcript],
  )
  useEffect(() => {
    if (tab !== 2 || !section.current || query || active < 0) return
    const list = section.current
    const el = list.querySelector<HTMLElement>('[aria-current=true]')
    if (
      el &&
      (el.offsetTop < list.scrollTop || el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight)
    ) {
      list.scrollTop = Math.max(0, el.offsetTop - list.clientHeight / 3)
    }
  }, [active, tab, query])
  const play = (s: number) => (
    <button className="jump" onClick={() => seek(s)} aria-label={'Go to ' + timecode(s)}>
      <Play size={12} fill="currentColor" />
      {timecode(s)}
    </button>
  )
  return (
    <section className="review">
      <div className="review-head">
        <div className="tabs">
          {[3, 0, 1, 2].map((i) => (
            <button
              key={i}
              className={tab === i ? 'selected' : ''}
              aria-pressed={tab === i}
              onClick={() => {
                setTab(i)
                setFilter('all')
              }}
            >
              {tabs[i]}
              {i !== 2 && (
                <small>{i === 3 ? clusters.length : i === 0 ? moments.length : checks.length}</small>
              )}
            </button>
          ))}
        </div>
        {tab === 3 ? (
          <select
            aria-label="Filter clusters"
            value={minimum}
            onChange={(e) => setMinimum(+e.target.value)}
          >
            <option value="2">2+ shifts</option>
            <option value="3">3+ shifts</option>
            <option value="4">All four shifts</option>
          </select>
        ) : tab === 2 ? (
          <div className="search">
            <Search size={16} />
            <input
              placeholder="Find in transcript"
              aria-label="Find in transcript"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button onClick={() => setQuery('')} aria-label="Clear search">
                <X size={15} />
              </button>
            )}
          </div>
        ) : (
          <select value={filter} aria-label="Filter results" onChange={(e) => setFilter(e.target.value)}>
            <option value="all">{tab === 0 ? 'All signals' : 'All findings'}</option>
            {tab === 0
              ? Object.entries(tracks).map(([name, s]) => (
                  <option key={name} value={name}>
                    {s.title}
                  </option>
                ))
              : Object.entries(findings).map(([name, f]) => (
                  <option key={name} value={name}>
                    {f.label}
                  </option>
                ))}
          </select>
        )}
      </div>
      {tab === 3 && (
        <ClusterList
          items={clusters}
          report={report}
          active={clusters.find((c) => time >= c.start && time < c.end)}
          seek={seek}
          inspect={inspect}
        />
      )}
      {tab === 0 && (
        <div>
          {moments.length === 0 && <p className="quiet">No large changes were measured in this clip.</p>}
          {Object.keys(tracks).includes(filter) && !moments.some((m) => m.metric === filter) && (
            <p className="quiet">No key moments for this signal.</p>
          )}
          {moments
            .filter((m) => !(filter in tracks) || filter === m.metric)
            .map((m) => {
              const spec = tracks[m.metric]
              return (
                <button
                  key={m.start}
                  onClick={() => seek(m.start)}
                  className="moment"
                  aria-current={Math.abs(time - m.start) < 0.4}
                >
                  <span className="jump">
                    <Play size={12} fill="currentColor" />
                    {timecode(m.start)}
                  </span>
                  <span className="metric">
                    <spec.icon color={spec.colour} size={18} />
                    {spec.title}
                  </span>
                  <span className="delta" style={{ color: spec.colour }}>
                    {formatValue(m.metric, m.before)} <ArrowRight size={13} />{' '}
                    {formatValue(m.metric, m.after)} {spec.unit}
                  </span>
                  <span className="note">{m.note}</span>
                  <ArrowUpRight size={17} />
                </button>
              )
            })}
        </div>
      )}
      {tab === 1 && (
        <>
          {!checks.length && <p className="quiet">No public claims were checked for this recording.</p>}
          {filter in findings && !checks.some((c) => c.finding === filter) && (
            <p className="quiet">No checks match this filter.</p>
          )}
          {checks
            .filter((c) => !(filter in findings) || c.finding === filter)
            .map((item, i) => {
              const f = findings[item.finding as Finding]
              return (
                <article className="claim" key={i} aria-current={time >= item.start && time < item.end}>
                  {play(item.start)}
                  <span className="finding" style={{ color: f.colour }}>
                    <f.icon size={17} />
                    {f.label}
                  </span>
                  <Evidence item={item} report={report} />
                </article>
              )
            })}
        </>
      )}
      {tab === 2 && (
        <div ref={section} className="transcript">
          {!visible.length && (
            <p className="quiet">{query ? 'No matches.' : 'There’s no transcript for this video.'}</p>
          )}
          {visible.map((s) => (
            <button key={s.i} onClick={() => seek(s.start)} aria-current={s.i === active}>
              <span className="jump">{timecode(s.start)}</span>
              <span>{s.text}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  )
})

export function Evidence({ item, report }: { item: Claim; report: Report }) {
  const { transcript } = report
  return (
    <div>
      <h3>{item.claim}</h3>
      <p>{item.explanation}</p>
      <div className="sources">
        {item.sources.map((s) => (
          <a key={s} href={s} target="_blank" rel="noreferrer">
            {new URL(s).hostname.replace(/^www\./, '')} <ArrowUpRight size={14} />
          </a>
        ))}
      </div>
      <details>
        <summary>Transcript</summary>
        <p>
          {transcript
            .filter((t) => t.start >= item.start && t.start < item.end)
            .map((t) => t.text)
            .join(' ')}
        </p>
      </details>
    </div>
  )
}
