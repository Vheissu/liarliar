import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, Trash2, X } from 'lucide-react'
import { findings } from './Review'
import { risk, timecode, type Job, type Report } from './model'

export function Dialog({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      aria-labelledby="dialog-title"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="shell">
        <div className="dialog-head">
          <h2 id="dialog-title">{title}</h2>
          <button aria-label="Close" onClick={close}>
            <X size={21} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function History({
  jobs,
  active,
  open,
  remove,
}: {
  jobs: Job[]
  active: string
  open: (id: string) => void
  remove: (id: string) => Promise<void>
}) {
  const [confirm, setConfirm] = useState('')
  return (
    <div className="history-list">
      {jobs.map((item) => (
        <div className="history-item" key={item.id}>
          <button className="open-job" disabled={item.state !== 'ready'} onClick={() => open(item.id)}>
            <strong>{item.title}</strong>
            <span>
              {item.channel} · {item.state === 'ready' ? timecode(item.duration!) : item.stage} ·{' '}
              {new Date(item.created * 1000).toLocaleDateString('en-AU', {
                day: 'numeric',
                month: 'short',
              })}
            </span>
          </button>
          {item.id === active && <Check className="mint" size={17} />}
          {confirm === item.id ? (
            <div className="confirm">
              <button onClick={() => setConfirm('')}>Keep</button>
              <button onClick={() => void remove(item.id)}>Delete</button>
            </div>
          ) : (
            <button
              className="trash"
              onClick={() => setConfirm(item.id)}
              aria-label={'Delete ' + item.title}
            >
              <Trash2 size={17} />
            </button>
          )}
        </div>
      ))}
      <div className="history-item">
        <button className="open-job" onClick={() => open('sample')}>
          <strong>PRISM: The Snowden interview</strong>
          <span>Sample · 00:32 · Praxis Films / Laura Poitras</span>
        </button>
        {active === 'sample' && <Check className="mint" size={17} />}
      </div>
      <p>Deleting an analysis removes its local video, transcript and measurements.</p>
    </div>
  )
}

export function RiskDetails({ report }: { report: Report }) {
  const { score, review, total } = risk(report.checks)
  return (
    <>
      {total > 0 ? (
        <>
          <p className="big-number">
            {score}
            <small> / 100</small>
          </p>
          <p>
            {review} of {total} selected claims across this recording need review.
          </p>
          <div className="counts">
            {Object.entries(findings).map(([key, f]) => (
              <div key={key}>
                <f.icon color={f.colour} size={18} />
                {f.label}
                <strong>{report.checks.filter((item) => item.finding === key).length}</strong>
              </div>
            ))}
          </div>
        </>
      ) : (
        <p>There are no checked claims in this video, so there’s no score.</p>
      )}
      <p>
        The score is the percentage of checked claims with mixed, contradictory or insufficient evidence.
        All speakers count. An unresolved claim may still be true.
      </p>
      <p>Voice and movement play no part in the score. It can’t tell you whether someone lied.</p>
    </>
  )
}

export function Guide() {
  return (
    <div className="guide">
      <p>
        Use the traces to find a moment. Open <strong>Claim checks</strong> to compare what was said with
        the linked sources. Body language alone can’t establish that someone lied.
      </p>
      <h3>Focus</h3>
      <p>
        Add timestamps where the box tracks the same face. The line under the waveform shows matching
        stretches. Turn off <strong>Skip others</strong> to watch the full conversation. A match can be
        wrong, especially in wide shots. Claim checks cover everyone.
      </p>
      <h3>Clusters</h3>
      <p>
        The dashed lines show recent baseline readings. Two or more sustained shifts in two seconds form a
        cluster. Tap <strong>Signal shifts</strong> to compare the readings. A cut, a change of speaker or a
        tracking break resets the baseline.
      </p>
      <h3>Signals</h3>
      <p>
        Pitch estimates the frequency of voiced sound. The eye trace follows horizontal iris position as a
        percentage of eye width from centre. Head rotation tracks yaw in degrees. Body movement measures
        shoulder speed as a percentage of shoulder width per second.
      </p>
      <p>
        Gaps mean there’s no reliable reading. Glasses, music and camera movement can affect the traces. The
        face in view may belong to someone listening. Speaker labels apply within short audio sections and
        can change between them.
      </p>
      <h3>Claim checks</h3>
      <p>
        GPT-6.3 Astra checks up to ten public claims against web sources. Claim risk shows the share that
        need review. Transcripts and source checks can contain mistakes, so listen to the original wording.
      </p>
      <h3>Playback</h3>
      <p>
        Use the space bar to play or pause. The arrow keys skip five seconds. Comma and full stop step one
        frame at a time.
      </p>
      <h3>Data</h3>
      <p>
        Recordings and measurements stay on this computer. With an API key, the app sends audio to OpenAI
        for transcription and speaker labels, plus the transcript, video details, selected frame pairs and
        measurements for analysis. Claim checks use web search. API charges apply.
      </p>
      <h3>Research</h3>
      <ul>
        <li>
          <a href="https://doi.org/10.1146/annurev-psych-010418-103135" target="_blank" rel="noreferrer">
            Vrij et al. (2019) on nonverbal cues
          </a>
        </li>
        <li>
          <a href="https://doi.org/10.1371/journal.pone.0040259" target="_blank" rel="noreferrer">
            Wiseman et al. (2012) on eye movement
          </a>
        </li>
        <li>
          <a href="https://doi.org/10.1002/acp.1190" target="_blank" rel="noreferrer">
            Sporer and Schwandt (2006) on speech
          </a>
        </li>
      </ul>
    </div>
  )
}
