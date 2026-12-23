import { memo, useMemo, useState } from 'react'
import { ArrowUpRight, EyeOff, Play } from 'lucide-react'
import { timecode } from './model'
import { isCluster, rankReactions, reactionSeconds, type Reaction } from './questions'
import { riskColour } from './Roll'
import { groups } from './TellReview'
import type { Tell } from './tells'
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
    <article className={isCluster(item) ? 'question hot' : 'question'} aria-current={active}>
      <span className="question-no number">{item.number}</span>
      <div>
        <button className="question-ask" onClick={() => play(item)}>
          <Play size={12} fill="currentColor" />
          <span className="number">{timecode(item.start)}</span>
          <strong>{item.text}</strong>
        </button>
        {item.reply && <p>{item.reply.text}</p>}
        <div className="question-signs">
          {item.tells.map((t) => {
            const { icon: Icon, ink } = groups[t.group]
            return (
              <button key={t.kind} onClick={() => inspect(t)}>
                <Icon size={14} color={ink} />
                {t.title}
                <span className="number">+{Math.max(0, t.at - item.end).toFixed(1)}s</span>
              </button>
            )
          })}
          {!item.tells.length && (
            <span>
              {item.visible ? (
                'No signs in the first five seconds'
              ) : (
                <>
                  <EyeOff size={14} /> The face is off camera
                </>
              )}
            </span>
          )}
        </div>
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
  items,
  time,
  play,
  inspect,
  hasTranscript,
}: {
  items: Reaction[]
  time: number
  play: (r: Reaction) => void
  inspect: (t: Tell) => void
  hasTranscript: boolean
}) {
  const [order, setOrder] = useState<'time' | 'signs'>('signs')
  const list = useMemo(() => (order === 'time' ? items : rankReactions(items)), [items, order])
  if (!items.length)
    return (
      <p className="quiet">
        {hasTranscript
          ? 'No question and answer pairs stood out in this transcript.'
          : 'Questions come from the transcript, and this analysis doesn’t have one.'}
      </p>
    )
  const clusters = items.filter(isCluster).length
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
          . {clusters ? clusters + ' of ' + items.length : 'None of the ' + items.length}
          {clusters === 1 ? ' reaches' : ' reach'} that here.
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
