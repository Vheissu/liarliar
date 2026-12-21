import { memo, useLayoutEffect, useRef } from 'react'
import {
  ArrowUpRight,
  AudioLines,
  ChevronRight,
  CircleCheck,
  Eye,
  Hand,
  MessageSquareDiff,
  Play,
  ScanFace,
  RotateCcw,
} from 'lucide-react'
import { FeatureFrames } from './FeatureFrames'
import { Dialog } from './Dialogs'
import { excerpt } from './behaviour'
import { timecode, type Analysis, type Report } from './model'
import type { Tell, TellGroup } from './tells'

export const groups = {
  Mismatch: { icon: MessageSquareDiff, colour: '#ff9284' },
  'In sync': { icon: CircleCheck, colour: '#76f4bf' },
  Eyes: { icon: Eye, colour: '#74bdff' },
  Face: { icon: ScanFace, colour: '#ffc076' },
  Body: { icon: Hand, colour: '#ff849c' },
  Voice: { icon: AudioLines, colour: '#a0d5c0' },
} satisfies Record<TellGroup, { icon: typeof Eye; colour: string }>

const ekman = [
  'Paul Ekman on gestures',
  'https://www.paulekman.com/blog/nonverbal-communication-and-deception/',
]
const gesture = ['Sporer & Schwandt on movement', 'https://doi.org/10.1037/1076-8971.13.1.1']
const voice = ['Sporer & Schwandt on speech', 'https://doi.org/10.1002/acp.1190']
const blink = ['Leal & Vrij on blinking', 'https://doi.org/10.1007/s10919-008-0051-0']
const head = {
  source: ekman,
  note: 'Ekman calls a brief gesture that contradicts the words an emblematic slip. Listen for emphasis, a quotation or a response to the other speaker before reading it as disagreement.',
}
const fieldNotes: Record<string, { source: string[]; note: string }> = {
  brow: {
    source: ['Clift & Rossi on eyebrow raises', 'https://doi.org/10.7146/si.v6i3.142897'],
    note: 'A quick eyebrow flash can invite a response. Watch what happens just after the speaker makes a joke or hints at something.',
  },
  furrow: {
    source: ['Marono et al. on gesture sequences', 'https://doi.org/10.1007/s11896-017-9238-9'],
    note: 'In a study of recorded answers, a furrow sometimes came just before a head tilt or shake. Watch the order of the movements. Concentrating can also bring the brows together.',
  },
  smile: {
    source: ['In Search of Duping Delight', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9537388/'],
    note: 'One idea behind “duping delight” is that a smile slips out after a successful bluff. Watch the corners of the mouth as the smile fades. Speech can stretch them too.',
  },
  both: {
    source: ['Jehoul et al. on shrugs', 'https://doi.org/10.1515/lingvan-2016-0082'],
    note: 'Watch the palms and eyebrows as the shoulders rise. A shrug can express uncertainty or suggest the answer seems obvious.',
  },
  tilt: {
    source: ['Marono et al. on gesture sequences', 'https://doi.org/10.1007/s11896-017-9238-9'],
    note: 'Both groups in the study tilted their heads. Look back a second for a brow movement or a question from the other speaker.',
  },
  nod: head,
  shake: head,
  rebound: {
    source: blink,
    note: 'In a small experiment, participants blinked less while giving a fabricated account and more just afterwards. Check where this pause falls in the answer. Concentrating can produce a similar pattern.',
  },
  burst: {
    source: blink,
    note: 'Timing matters more than the blink count. Compare the burst with the last long pause and the end of the sentence. Dry eyes and glare also cause rapid blinking.',
  },
  lips: {
    source: [
      'Joe Navarro on lip compression',
      'https://www.psychologytoday.com/us/blog/spycatcher/200911/the-lips-dont-lie',
    ],
    note: 'Navarro looks for lip compression as a sign of tension. Compare the hold with the person’s usual pauses between words.',
  },
  touch: {
    source: [
      'Joe Navarro on self-touch',
      'https://www.psychologytoday.com/us/blog/spycatcher/200911/body-language-secrets-of-the-neck',
    ],
    note: 'Navarro describes face and neck touching as possible self-soothing. The camera measures proximity in the image. Replay to check whether the hand actually makes contact.',
  },
  shrug: {
    source: ekman,
    note: 'Ekman describes a partial shrug that can slip out while someone sounds certain. Check the words and whether the person is simply changing position.',
  },
  freeze: {
    source: [
      'Joe Navarro on stillness',
      'https://www.psychologytoday.com/us/blog/spycatcher/201108/body-language-basics',
    ],
    note: 'A sudden stop can mark a shift in attention or tension. Replay the preceding question and listen for a pause at the same time.',
  },
  quiet: {
    source: gesture,
    note: 'Some studies found less hand movement during fabricated accounts. This comparison uses the same visible wrist before and after the slowdown.',
  },
  rhythm: {
    source: ['Hillman, Vrij & Mann on hand gestures', 'https://doi.org/10.1111/j.2044-8333.2011.02014.x'],
    note: 'In one interview experiment, truth tellers used more rhythmic gestures. Watch whether the hand movements follow the stressed words.',
  },
  gaze: {
    source: ['Wiseman et al. on eye movements', 'https://doi.org/10.1371/journal.pone.0040259'],
    note: 'What word lands just before the glance? Watch for the moment the eyes flick back to their starting position.',
  },
  away: {
    source: ['Glenberg et al. on gaze and recall', 'https://pubmed.ncbi.nlm.nih.gov/9701957/'],
    note: 'Watch for a detail the speaker has to dig up. In memory experiments, people often looked away when a question got harder.',
  },
  steady: {
    source: ['Mann et al. on eye contact', 'https://doi.org/10.1007/s10919-012-0132-y'],
    note: 'In an airport study, people who lied appeared to make more deliberate eye contact. Replay the change from scanning to holding still. Can you see who they’re looking at?',
  },
  closure: {
    source: ['Hömke et al. on long blinks', 'https://doi.org/10.1371/journal.pone.0208030'],
    note: 'Look for the end of a sentence or a nod. In a conversation experiment, speakers gave shorter answers when a virtual listener blinked slowly.',
  },
  pause: {
    source: ['Zhang et al. on speech timing', 'https://doi.org/10.1371/journal.pone.0263852'],
    note: 'Players in a bluffing game paused longer and more often when they lied. Listen for what comes next, especially a restart or a change of wording.',
  },
  pitch: {
    source: voice,
    note: 'Studies found a small average rise in pitch during deceptive speech. Listen for a change in emphasis, background music or a different voice.',
  },
  delay: {
    source: voice,
    note: 'Longer response times appeared in some deception studies. Check the difficulty of the question, interruptions and editing before interpreting the gap.',
  },
}

function words(tell: Tell, report: Report) {
  return (
    (tell.segment != null && report.transcript.find((s) => s.start === tell.segment)?.text) ||
    excerpt(report.transcript, tell.at)
  )
}

export function TellOverlay({ tell, inspect }: { tell: Tell; inspect: (tell: Tell) => void }) {
  const spec = groups[tell.group]
  return (
    <button className="live-tell" onClick={() => inspect(tell)} aria-label={'Inspect ' + tell.title}>
      <span style={{ color: spec.colour }}>
        <spec.icon size={14} />
        {tell.group}
        {tell.voiceChange && <small>Voice change</small>}
      </span>
      <strong>{tell.title}</strong>
    </button>
  )
}

export const TellList = memo(function TellList({
  items,
  report,
  active,
  seek,
  inspect,
  replay,
}: {
  items: Tell[]
  report: Report
  active: Tell | undefined
  seek: (time: number) => void
  inspect: (t: Tell) => void
  replay: (t: Tell) => void
}) {
  const listRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const list = listRef.current
    const row = list?.querySelector<HTMLElement>('[aria-current=true]')
    if (!list || !row) return
    if (
      row.offsetTop < list.scrollTop ||
      row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight
    )
      list.scrollTop = Math.max(0, row.offsetTop - list.clientHeight / 3)
  }, [active, items])
  if (!items.length) return <p className="quiet">No tells match this selection.</p>
  return (
    <div ref={listRef} className="tell-list">
      {items.map((tell) => {
        const spec = groups[tell.group]
        const label = timecode(tell.at, true)
        return (
          <div className="tell-row" key={tell.kind + '-' + tell.at} aria-current={active === tell}>
            <button
              className="jump"
              aria-label={'Replay ' + tell.title + ' at ' + label}
              onClick={() => replay(tell)}
              title="Replay this moment"
            >
              <Play size={12} fill="currentColor" />
              {label}
            </button>
            <button
              className="tell-jump"
              aria-label={'Jump to ' + tell.title + ' at ' + label}
              onClick={() => seek(tell.at + 0.0001)}
            >
              <span className="tell-type" style={{ color: spec.colour }}>
                <spec.icon size={17} />
                {tell.group}
              </span>
              <span className="tell-name">{tell.title}</span>
              <span className="note">{words(tell, report) || tell.detail}</span>
            </button>
            <button
              className="inspect"
              aria-label={'Details for ' + tell.title + ' at ' + label}
              onClick={() => inspect(tell)}
            >
              Details
              <ChevronRight size={15} />
            </button>
          </div>
        )
      })}
    </div>
  )
})

export function TellDetails({
  tell,
  data,
  runs,
  jump,
  close,
  replay,
}: {
  tell: Tell
  data: Analysis
  runs: Int32Array
  jump: (time: number) => void
  close: () => void
  replay: (t: Tell) => void
}) {
  const spec = groups[tell.group]
  const quote = words(tell, data.report)
  const { note, source } = fieldNotes[tell.kind]
  return (
    <Dialog title={tell.title} close={close}>
      <div className="tell-type" style={{ color: spec.colour }}>
        <spec.icon size={17} />
        {tell.group}
        <span className="number">{timecode(tell.at, true)}</span>
      </div>
      {(tell.group === 'Eyes' || ['brow', 'furrow', 'smile', 'lips'].includes(tell.kind)) && (
        <FeatureFrames
          {...{ tell, data, runs }}
          jump={(time) => {
            close()
            jump(time)
          }}
        />
      )}
      {quote && <blockquote>{quote}</blockquote>}
      <p>{tell.detail}</p>
      {tell.voiceChange && (
        <p className="voice-change">The speaker label changes here. Check whose voice you hear.</p>
      )}
      <h3>What to watch</h3>
      <p>
        {tell.group === 'In sync'
          ? 'The word and head movement point the same way. Listen for the word landing on the gesture, or a listener nodding along.'
          : note}
      </p>
      <a className="reading-link" href={source[1]} rel="noreferrer" target="_blank">
        {source[0]} <ArrowUpRight size={14} />
      </a>
      <button
        className="analyse replay"
        onClick={() => {
          close()
          replay(tell)
        }}
      >
        <RotateCcw size={16} />
        Replay moment
      </button>
    </Dialog>
  )
}
