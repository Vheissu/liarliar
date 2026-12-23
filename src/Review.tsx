import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Search, X, Play } from 'lucide-react'
import { timecode, tracks, formatValue, type Segment, type Report } from './model'
import type { Cluster, Reading } from './behaviour'
import { DiscoveryReview } from './DiscoveryReview'
import { Contradictions } from './ComparisonReview'
import type { CustomClip } from './reel'
import { ClusterList } from './Clusters'
import { QuestionList } from './QuestionList'
import type { Reaction } from './questions'
import { TellList, groups } from './TellReview'
import { tellFilters, filterTells, type Tell } from './tells'
import './review.css'

const tabs = [
  'Tells',
  'Questions',
  'Transcript',
  'Shorts',
  'Contradictions',
  'Signal shifts',
  'Key moments',
] as const
export type ReviewTab = (typeof tabs)[number]
export const Review = memo(function Review({
  report,
  makeShort,
  savedClips,
  playPassage,
  time,
  seek,
  tab,
  setTab,
  clusters,
  minimum,
  setMinimum,
  inspect,
  tells,
  selected,
  active: activeTell,
  pick,
  questions,
  ask,
  tellFilter,
  setTellFilter,
  showTell,
  replay,
  hidden,
  restore,
}: {
  tells: Tell[]
  selected: Tell[]
  active: Tell | undefined
  pick: (tell: Tell) => void
  questions: Reaction[]
  ask: (question: Reaction) => void
  tellFilter: string
  setTellFilter: (value: string) => void
  showTell: (tell: Tell) => void
  replay: (tell: Tell) => void
  clusters: Cluster[]
  hidden: number
  restore: () => void
  minimum: number
  setMinimum: (n: number) => void
  inspect: (reading: Reading) => void
  report: Report
  makeShort: (items: CustomClip[]) => void
  savedClips?: CustomClip[]
  playPassage: (segment: Segment) => void
  time: number
  seek: (t: number) => void
  tab: ReviewTab
  setTab: (n: ReviewTab) => void
}) {
  const { moments, transcript } = report
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const section = useRef<HTMLDivElement>(null)
  const active = transcript.findIndex((s) => s.start <= time && time < s.end)
  const counts: Partial<Record<ReviewTab, number>> = {
    Tells: selected.length,
    Questions: questions.length,
    'Signal shifts': clusters.length,
    'Key moments': moments.length,
  }
  const visible = useMemo(
    () =>
      transcript
        .map((item, i) => ({ ...item, i }))
        .filter((item) => item.text.toLowerCase().includes(query.toLowerCase())),
    [query, transcript],
  )
  useEffect(() => {
    if (tab !== 'Transcript' || !section.current || query || active < 0) return
    const list = section.current
    const el = list.querySelector<HTMLElement>('[aria-current=true]')
    if (
      el &&
      (el.offsetTop < list.scrollTop || el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight)
    ) {
      list.scrollTop = Math.max(0, el.offsetTop - list.clientHeight / 3)
    }
  }, [active, tab, query])
  return (
    <section className="review">
      <div className="review-head">
        <div className="tabs">
          {tabs.map((i) => (
            <button
              key={i}
              className={tab === i ? 'selected' : ''}
              aria-pressed={tab === i}
              onClick={() => {
                setTab(i)
                setFilter('all')
              }}
            >
              {i}
              {counts[i] != null && <small>{counts[i]}</small>}
            </button>
          ))}
        </div>
        {tab === 'Contradictions' || tab === 'Shorts' || tab === 'Questions' ? null : tab === 'Tells' ? (
          <select
            aria-label="Filter tells"
            value={tellFilter}
            onChange={(e) => setTellFilter(e.target.value)}
          >
            <option value="All tells">All tells ({tells.length})</option>
            {Object.keys(groups).map((g) => (
              <option key={g} value={g}>
                {g} ({tells.filter((t) => t.group === g).length})
              </option>
            ))}
            {Object.entries(tellFilters).map(([label, options]) => (
              <optgroup key={label} label={label}>
                {Object.keys(options).map((key) => (
                  <option key={key} value={key}>
                    {key} ({filterTells(tells, key).length})
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        ) : tab === 'Signal shifts' ? (
          <select
            aria-label="Filter signal shifts"
            value={minimum}
            onChange={(e) => setMinimum(+e.target.value)}
          >
            <option value="2">2+ shifts</option>
            <option value="3">3+ shifts</option>
            <option value="4">All four shifts</option>
          </select>
        ) : tab === 'Transcript' ? (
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
            <option value="all">All signals</option>
            {Object.entries(tracks).map(([name, s]) => (
              <option key={name} value={name}>
                {s.title}
              </option>
            ))}
          </select>
        )}
      </div>
      <DiscoveryReview
        report={report}
        visible={tab === 'Shorts'}
        play={playPassage}
        makeShort={makeShort}
        saved={savedClips}
      />
      <Contradictions
        report={report}
        visible={tab === 'Contradictions'}
        play={playPassage}
        makeShort={makeShort}
      />
      {tab === 'Tells' && (
        <TellList
          items={selected}
          active={activeTell}
          inspect={showTell}
          {...{ report, pick, replay, hidden, restore }}
        />
      )}
      {tab === 'Questions' && (
        <QuestionList
          seat={!!report.questions?.length}
          items={questions}
          time={time}
          play={ask}
          inspect={showTell}
          hasTranscript={transcript.length > 0}
        />
      )}
      {tab === 'Signal shifts' && (
        <ClusterList
          items={clusters}
          report={report}
          active={clusters.find((c) => time >= c.start && time < c.end)}
          seek={seek}
          inspect={inspect}
        />
      )}
      {tab === 'Key moments' && (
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
                  className="key-moment"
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
                </button>
              )
            })}
        </div>
      )}
      {tab === 'Transcript' && (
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
