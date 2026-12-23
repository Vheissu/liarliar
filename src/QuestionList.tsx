import { memo, useMemo, useState } from 'react'
import { ArrowUpRight, Play } from 'lucide-react'
import { timecode } from './model'
import { isCluster, rankReactions, reactionSeconds, type Reaction } from './questions'
import { riskColour } from './Roll'
import type { Tell } from './tells'
import { Signs } from './Verdict'
import './questions.css'

const Row = memo(function Row({
  item,
  active,
  play,
  inspect,
}: {
  item: Reaction
  active: boolean
  play: (r: Reaction) => void
  inspect: (t: Tell) => void
}) {
  return (
    <article
      className={'question-row' + (item.control ? ' warm-up' : isCluster(item) ? ' hot' : '')}
      aria-current={active}
    >
      <span className="question-no number">{item.number}</span>
      <div>
        <button className="question-ask" onClick={() => play(item)}>
          <Play size={12} fill="currentColor" />
          <span className="number">{timecode(item.start)}</span>
          <strong>{item.text}</strong>
        </button>
        {item.reply && <p>{item.reply.text}</p>}
        <Signs item={item} inspect={inspect} />
      </div>
      <dl>
        <div>
          <dt>Reply after</dt>
          <dd className="number">{item.delay == null ? '–' : item.delay.toFixed(1) + 's'}</dd>
        </div>
        <div>
          <dt>Shifts</dt>
          <dd className="number">{item.shifts ?? '–'}</dd>
        </div>
        <div>
          <dt>Peak</dt>
          <dd className="number" style={{ color: riskColour(item.peak) }}>
            {item.peak < 0 ? '–' : item.peak}
          </dd>
        </div>
      </dl>
    </article>
  )
})

export function QuestionList({
  seat,
  items,
  time,
  play,
  inspect,
  hasTranscript,
}: {
  // The questions came from a hot seat recording, in an order someone chose.
  seat: boolean
  items: Reaction[]
  time: number
  play: (r: Reaction) => void
  inspect: (t: Tell) => void
  hasTranscript: boolean
}) {
  const [order, setOrder] = useState<'time' | 'signs'>(seat ? 'time' : 'signs')
  const list = useMemo(() => (order === 'time' ? items : rankReactions(items)), [items, order])
  if (!items.length)
    return (
      <p className="quiet">
        {hasTranscript
          ? 'No question and answer pairs stood out in this transcript.'
          : 'Questions come from the transcript, and this analysis doesn’t have one.'}
      </p>
    )
  const real = items.filter((r) => !r.control)
  const clusters = real.filter(isCluster).length
  return (
    <div className="questions">
      <div className="questions-head">
        <p>
          Former CIA interviewers watch the first five seconds after a question for{' '}
          <a
            href="https://www.supersummary.com/spy-the-lie/chapters-3-5-summary"
            target="_blank"
            rel="noreferrer"
          >
            two or more different signs
            <ArrowUpRight size={12} />
          </a>
          .{' '}
          {real.length === 1
            ? 'The only question here ' + (clusters ? 'reaches that.' : 'doesn’t reach that.')
            : (clusters ? clusters + ' of ' + real.length : 'None of the ' + real.length) +
              (clusters === 1 ? ' reaches' : ' reach') +
              ' that here.'}
        </p>
        <div className="segments" role="group" aria-label="Sort questions">
          <button aria-pressed={order === 'signs'} onClick={() => setOrder('signs')}>
            Most signs
          </button>
          <button aria-pressed={order === 'time'} onClick={() => setOrder('time')}>
            Video order
          </button>
        </div>
      </div>
      {list.map((item) => (
        <Row
          key={item.end}
          item={item}
          active={time >= item.start && time < item.end + reactionSeconds}
          play={play}
          inspect={inspect}
        />
      ))}
    </div>
  )
}
