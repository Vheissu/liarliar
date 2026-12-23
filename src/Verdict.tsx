import { useState } from 'react'
import { EyeOff, Play } from 'lucide-react'
import { measures } from './baseline'
import type { Reaction } from './questions'
import { record, saveGuess, savedGuesses, strength, strongest } from './seat'
import { groups } from './TellReview'
import type { Tell } from './tells'
import './verdict.css'

const amount = (n: number) => (n >= 20 ? Math.round(n) : n.toFixed(1))

export function Signs({ item, inspect }: { item: Reaction; inspect: (t: Tell) => void }) {
  const changes = item.changes.filter((c) => c.notable)
  return (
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
      {changes.map(({ measure, now, usual, ratio }) => {
        const { title, unit, group, more, less } = measures[measure]
        const { icon: Icon, ink } = groups[group]
        return (
          <span key={measure} className="question-change" title={title + ', ' + unit}>
            <Icon size={14} color={ink} />
            {ratio > 1 ? more : less}
            <span className="number">
              {amount(usual)} → {amount(now)}
            </span>
          </span>
        )
      })}
      {!item.tells.length && !changes.length && (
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
  )
}

const list = (numbers: number[]) =>
  numbers.length < 2
    ? 'Question ' + numbers[0]
    : 'Questions ' + numbers.slice(0, -1).join(', ') + ' and ' + numbers.at(-1)

// Commit to one answer, let the person say what was true, and keep score
// against picking at random.
export function Verdict({
  id,
  items,
  play,
  inspect,
}: {
  id: string
  items: Reaction[]
  play: (r: Reaction) => void
  inspect: (t: Tell) => void
}) {
  const real = items.filter((r) => !r.control)
  const pick = strongest(real)
  const [guesses, setGuesses] = useState(savedGuesses)
  const guess = guesses.find((g) => g.id === id)
  const [lies, setLies] = useState<number[]>(guess?.lies ?? [])
  if (real.length < 2) return null
  if (!pick)
    return (
      <section className="verdict">
        <div>
          <h3>No pick this time</h3>
          <p>The answers all looked alike, so nothing singles one out.</p>
        </div>
      </section>
    )
  const most = Math.max(...real.map(strength))
  const { played, right, chance } = record(guesses)
  const caught = guess?.lies.includes(pick.number)
  return (
    <section className={'verdict' + (guess ? (caught ? ' right' : ' wrong') : '')}>
      <div>
        {guess ? (
          <h3 role="status">
            {caught
              ? 'Caught. Question ' + pick.number + ' was a lie'
              : guess.lies.length
                ? 'Missed. The lie was ' + list(guess.lies).toLowerCase()
                : 'Missed. Every answer was true'}
          </h3>
        ) : (
          <h3>Liar Liar picks question {pick.number}</h3>
        )}
        <button className="verdict-ask" onClick={() => play(pick)}>
          <Play size={12} fill="currentColor" />
          {guess ? 'Liar Liar picked question ' + pick.number + ': ' : ''}
          {pick.text}
        </button>
        <Signs item={pick} inspect={inspect} />
        {guess && (
          <p className="verdict-record">
            That’s {right} right from {played} {played === 1 ? 'round' : 'rounds'}. Picking at random would
            average {chance.toFixed(1)}.
          </p>
        )}
      </div>
      <div className="verdict-chart">
        <span>How far each answer strayed</span>
        <div className="verdict-bars" role="group" aria-label="Which answers were lies?">
          {real.map((r) => {
            const lied = lies.includes(r.number)
            return (
              <button
                key={r.start}
                aria-pressed={lied}
                aria-label={'Question ' + r.number}
                title={r.text}
                disabled={!!guess}
                className={r === pick ? 'pick' : ''}
                onClick={() =>
                  setLies(lied ? lies.filter((n) => n !== r.number) : [...lies, r.number].sort())
                }
              >
                <i style={{ height: 6 + 54 * (strength(r) / most) }} />
                <span className="number">{r.number}</span>
                <small>{lied ? 'Lie' : guess ? 'True' : 'Lie?'}</small>
              </button>
            )
          })}
        </div>
      </div>
      <div className="verdict-answer">
        {!guess && <span>Which were lies? Select them on the chart.</span>}
        {guess ? (
          <button className="verdict-change" onClick={() => setGuesses(saveGuess(id, null))}>
            Change what was true
          </button>
        ) : (
          <button
            className={lies.length ? 'analyse' : 'verdict-true'}
            onClick={() =>
              setGuesses(
                saveGuess(id, {
                  lies,
                  right: lies.includes(pick.number),
                  chance: lies.length / real.length,
                }),
              )
            }
          >
            {lies.length ? 'Check the pick' : 'They were all true'}
          </button>
        )}
      </div>
    </section>
  )
}
