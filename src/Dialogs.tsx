import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, Trash2, X } from 'lucide-react'
import { shortcuts } from './keys'
import { timecode, type Job } from './model'

export function Dialog({
  title,
  close,
  closed,
  children,
  className,
}: {
  title: string
  close: () => void
  // Browsers shut a dialog for good on a second Escape.
  closed?: () => void
  className?: string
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
      className={className}
      ref={dialog}
      aria-labelledby="dialog-title"
      onCancel={(e) => {
        // The owner decides. It may want to ask before throwing work away.
        e.preventDefault()
        close()
      }}
      onClose={closed ?? close}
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
      <p>Deleting an analysis removes its local video, transcript, measurements and highlight edits.</p>
    </div>
  )
}

function ShortcutList() {
  return (
    <dl className="shortcuts">
      {shortcuts.map(({ label, keys }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>
            {keys.map((key) => (
              <kbd key={key}>{key}</kbd>
            ))}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export function ShortcutsDialog({ close }: { close: () => void }) {
  return (
    <Dialog title="Keyboard shortcuts" close={close}>
      <ShortcutList />
    </Dialog>
  )
}

export function Guide() {
  return (
    <div className="guide">
      <p>
        Open <strong>Tells</strong> to find a gesture. Select its time to replay it, or{' '}
        <strong>Details</strong> to see what triggered it and the research behind it.
      </p>
      <h3>Spot the tell</h3>
      <p>
        Watch a silent clip and pick the movement the scanner caught. Use keys 1–3 or tap an answer to see
        the slow-motion replay. After the last round, choose <strong>Challenge a friend</strong> to play the
        same clips on this device.
      </p>
      <h3>Words and gestures</h3>
      <p>
        <strong>Mismatch</strong> marks an affirmative word with a head shake or a negative word with a nod.{' '}
        <strong>In sync</strong> marks agreement. The app checks English responses with word timestamps and
        visible jaw movement. A gesture can also be emphasis or a listener’s reaction.
      </p>
      <h3>Lie risk</h3>
      <p>
        Tap the score on the video to see which tells earned points. Click a spike to jump to that frame or
        replay a clip from <strong>Top moments</strong>. The timing control also sets the window for{' '}
        <strong>Combinations</strong>.
      </p>
      <h3>Charts</h3>
      <p>
        Pick a colour on the ring to filter the tells. Tap a bar to jump to the first tell in that interval.
        Tap the ring’s centre to show everything again.
      </p>
      <h3>Combinations</h3>
      <p>
        Pick a stack to compare the tells. Coloured bars show their detection windows. White ticks mark the
        times in the tell list. Choose <strong>Overlapping</strong> for windows that share time, or group
        markers within two or four seconds. Tap the green timestamp to replay the sequence.
      </p>
      <h3>Gaze trail</h3>
      <p>
        Blue shows where the irises appear most often. White traces the last three seconds. X increases to
        the right and Y increases downwards. Select <strong>Next shift</strong> to find a glance, then open{' '}
        <strong>Details</strong> to compare three close-ups.
      </p>
      <h3>Focus</h3>
      <p>
        Add timestamps where the box tracks the same face. The line under the waveform shows matching
        stretches. Turn off <strong>Skip others</strong> to watch the full conversation. A match can be
        wrong, especially in wide shots.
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
        Gaps mark missing readings. The face on screen may be listening to someone else. Speaker labels can
        change between audio sections.
      </p>
      <h3>Find Shorts</h3>
      <p>
        Open <strong>Shorts → Scan transcript</strong> to find viral moments and possible question dodges.
        The Hook Score rates a clip’s opening, clarity, surprise and payoff out of 25 each. Play the
        timestamp to hear the whole passage. <strong>Make Short</strong> saves a vertical cut with your
        analysis. You can edit the hook and timing before downloading.
      </p>
      <h3>Contradictions</h3>
      <p>
        Choose <strong>Scan transcript</strong> to compare statements from the full recording. A reversal
        means someone describes a change of position. A tension means the statements could still fit
        together. Play both quotes to check the speaker and the surrounding context.
      </p>
      <p>
        Choose <strong>Make Short</strong> to put the two passages in a vertical reel. Edit the question and
        preview the result before downloading. Use <strong>Pick two quotes</strong> to choose your own lines
        without a scan.
      </p>
      <h3>Highlight reel</h3>
      <p>
        Choose <strong>Export → New highlight</strong> to start at the current frame. Mark the start and end
        or type the times. Give the clip a title and click <strong>Add highlight</strong>.
      </p>
      <p>
        Open <strong>Export → Highlight reel</strong> to find your clips and up to five suggestions. Choose{' '}
        <strong>Edit</strong> to adjust the timing or preview a short. Drag the six-dot handle to move a
        clip. The app saves your edits and the order with this analysis.
      </p>
      <p>
        Choose <strong>Vertical 9:16</strong> to follow the tracked face. Tick{' '}
        <strong>Separate MP4s in a ZIP</strong> to save each clip as its own video. Both downloads follow
        the order of the checked clips.
      </p>
      <h3>Playback</h3>
      <ShortcutList />
      <h3>Data</h3>
      <p>
        Video and measurements are stored locally. With a key, the app sends audio to OpenAI for
        transcription and speaker labels. A second audio pass times individual answer words. GPT-6.3 Astra
        reviews selected frame pairs and measurements. API charges apply.
      </p>
      <h3>Research</h3>
      <ul>
        <li>
          <a href="https://doi.org/10.1146/annurev-psych-010418-103135" target="_blank" rel="noreferrer">
            Vrij et al. (2019) on nonverbal cues
          </a>
        </li>
        <li>
          <a href="https://doi.org/10.1007/s10919-012-0132-y" target="_blank" rel="noreferrer">
            Mann et al. (2012) on eye contact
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
