import { Info, RotateCcw, ChevronRight } from 'lucide-react'
import type { Tell } from './tells'
import { Dialog } from './Dialogs'
import { timecode, type Frame } from './model'
import { patterns } from './combinations'
import { breakdown, type Moment, type Risk } from './risk'
import { momentAround, riskColour } from './Roll'
import './risk.css'

export function RiskMeter({ value, explain }: { value: number; explain: () => void }) {
  return (
    <button
      className="risk-meter"
      aria-label="Lie risk score"
      onClick={explain}
      title="How the game score works"
    >
      <span>
        Lie risk <Info size={12} />
      </span>
      <strong style={{ color: riskColour(value) }}>
        {value < 0 ? '–' : value}
        <small> / 100</small>
      </strong>
      <span className="risk-level" aria-hidden="true">
        {Array.from({ length: 20 }, (_, i) => (
          <i key={i} style={{ background: i * 5 < value ? riskColour(i * 5) : '#445057' }} />
        ))}
      </span>
    </button>
  )
}

export function RiskDialog({
  risk,
  frames,
  current,
  shifts,
  inspect,
  close,
  replay,
}: {
  risk: Risk
  frames: Frame[]
  current: number
  shifts: number
  inspect: (tell: Tell) => void
  close: () => void
  replay: (moment: Moment) => void
}) {
  const score = risk.scores[current]
  const source = risk.drivers[current]
  return (
    <Dialog title="Lie risk" close={close}>
      <div className="risk-detail">
        <strong style={{ color: riskColour(score) }}>{score < 0 ? '–' : score} / 100</strong>
        <span className="number">{timecode(frames[current][0], true)}</span>
      </div>
      <p>This game score rewards clusters of tells. It can’t estimate the probability of a lie.</p>
      {score < 0 ? (
        <p>No face tracked in this selection.</p>
      ) : (
        <>
          {source && (
            <div className="risk-causes">
              {source.tells.map((t) => (
                <button
                  key={t.kind}
                  onClick={() => {
                    close()
                    inspect(t)
                  }}
                >
                  <span className="number">{timecode(t.at, true)}</span>
                  {t.title}
                  <ChevronRight size={14} />
                </button>
              ))}
            </div>
          )}
          {Object.entries(breakdown(risk, current, shifts)).map(([label, value]) =>
            value ? (
              <div key={label} className="risk-points">
                <span>{label}</span>
                <strong className="number">
                  {value > 0 ? '+' : ''}
                  {value}
                </strong>
              </div>
            ) : null,
          )}
          {source?.patterns.map((name) => (
            <a
              key={name}
              className="reading-link"
              href={patterns[name].url}
              target="_blank"
              rel="noreferrer"
            >
              {patterns[name].label} ↗
            </a>
          ))}
          <p className="risk-method">
            The strongest tell or combination counts once. Points fade over two seconds. Each signal shift
            adds four points.
          </p>
          <button
            className="analyse replay"
            onClick={() => {
              close()
              replay(momentAround(risk, frames, current))
            }}
          >
            <RotateCcw size={16} />
            Replay moment
          </button>
        </>
      )}
    </Dialog>
  )
}
