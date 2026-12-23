import { memo, useLayoutEffect, useRef } from 'react'
import {
  ArrowUpRight,
  AudioLines,
  ChevronRight,
  CircleCheck,
  Eye,
  EyeOff,
  Hand,
  MessageSquareDiff,
  Play,
  Quote,
  ScanFace,
  RotateCcw,
} from 'lucide-react'
import { FeatureFrames } from './FeatureFrames'
import { Dialog } from './Dialogs'
import { excerpt } from './behaviour'
import { onFace } from './looks'
import { timecode, type Analysis, type Report } from './model'
import { fieldNotes } from './notes'
import { palette } from './palette'
import type { Tell, TellGroup } from './tells'

const icons = {
  Mismatch: MessageSquareDiff,
  Words: Quote,
  Voice: AudioLines,
  Eyes: Eye,
  Face: ScanFace,
  Body: Hand,
  'In sync': CircleCheck,
} satisfies Record<TellGroup, typeof Eye>

// The order here sets the order of every legend, lane and stack.
export const groups = Object.fromEntries(
  (Object.keys(icons) as TellGroup[]).map((name) => [name, { icon: icons[name], ...palette[name] }]),
) as Record<TellGroup, (typeof palette)[TellGroup] & { icon: typeof Eye }>

function words(tell: Tell, report: Report) {
  return (
    (tell.segment != null && report.transcript.find((s) => s.start === tell.segment)?.text) ||
    excerpt(report.transcript, tell.at)
  )
}

// Mark the words that set off a tell. A phrase can run past the end of the
// line, so fall back to the part that is there.
function Quoted({ tell, text, brief = false }: { tell: Tell; text: string; brief?: boolean }) {
  const phrase = tell.phrase ?? tell.word
  if (!phrase) return <>{text}</>
  const lower = text.toLowerCase()
  let length = phrase.length
  while (length > 3 && !lower.includes(phrase.slice(0, length).toLowerCase())) length--
  const at = length > 3 || phrase.length <= 3 ? lower.indexOf(phrase.slice(0, length).toLowerCase()) : -1
  if (at < 0) return <>{text}</>
  // The list cuts long lines short, so start close to the words that matter.
  const from = brief && at > 26 ? Math.min(at, text.indexOf(' ', at - 18) + 1) : 0
  return (
    <>
      {from > 0 && '…'}
      {text.slice(from, at)}
      <mark>{text.slice(at, at + length)}</mark>
      {text.slice(at + length)}
    </>
  )
}

export function TellOverlay({ tell, inspect }: { tell: Tell; inspect: (tell: Tell) => void }) {
  const spec = groups[tell.group]
  return (
    <button className="live-tell" onClick={() => inspect(tell)} aria-label={'Inspect ' + tell.title}>
      <span style={{ color: spec.ink }}>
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
  hidden,
  restore,
  report,
  active,
  pick,
  inspect,
  replay,
}: {
  items: Tell[]
  // How many the person dismissed.
  hidden: number
  restore: () => void
  report: Report
  active: Tell | undefined
  pick: (t: Tell) => void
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
  const dismissed = hidden > 0 && (
    <p className="dismissed">
      You dismissed {hidden === 1 ? 'one tell' : hidden + ' tells'}.
      <button onClick={restore}>{hidden === 1 ? 'Bring it back' : 'Bring them back'}</button>
    </p>
  )
  if (!items.length)
    return (
      <>
        <p className="quiet">No tells match this selection.</p>
        {dismissed}
      </>
    )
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
              {timecode(tell.at)}
            </button>
            <button
              className="tell-jump"
              aria-label={'Jump to ' + tell.title + ' at ' + label}
              onClick={() => pick(tell)}
            >
              <span className="tell-name">
                <spec.icon size={17} color={spec.ink} />
                {tell.title}
              </span>
              <span className="note">
                <Quoted brief tell={tell} text={words(tell, report) || tell.detail} />
              </span>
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
      {dismissed}
    </div>
  )
})

// Shared by the side panel and, on a small screen, the dialog.
export function TellBody({
  tell,
  data,
  runs,
  jump,
  dismiss,
}: {
  tell: Tell
  data: Analysis
  runs: Int32Array
  jump: (time: number) => void
  dismiss: (tell: Tell) => void
}) {
  const quote = words(tell, data.report)
  const { note, source } = fieldNotes[tell.kind]
  return (
    <div className="tell-body">
      {onFace(tell) && <FeatureFrames {...{ tell, data, runs, jump }} />}
      {quote && (
        <blockquote>
          <Quoted tell={tell} text={quote} />
        </blockquote>
      )}
      <p>{tell.detail}</p>
      {tell.voiceChange && (
        <p className="voice-change">The speaker label changes here. Check whose voice you hear.</p>
      )}
      <p className="tell-note">
        {tell.word && tell.group === 'In sync'
          ? 'The word and head movement point the same way. Listen for the word landing on the gesture, or a listener nodding along.'
          : note}
      </p>
      <a className="reading-link" href={source[1]} rel="noreferrer" target="_blank">
        {source[0]} <ArrowUpRight size={14} />
      </a>
      <button
        className="tell-dismiss"
        title="Leave it out of the lists, charts and score"
        onClick={() => dismiss(tell)}
      >
        <EyeOff size={15} />
        Not a tell? Dismiss it
      </button>
    </div>
  )
}

export function TellDetails({
  tell,
  data,
  runs,
  jump,
  close,
  replay,
  dismiss,
}: {
  tell: Tell
  data: Analysis
  runs: Int32Array
  jump: (time: number) => void
  close: () => void
  replay: (t: Tell) => void
  dismiss: (t: Tell) => void
}) {
  const spec = groups[tell.group]
  return (
    <Dialog title={tell.title} close={close}>
      <div className="tell-type" style={{ color: spec.ink }}>
        <spec.icon size={17} />
        {tell.group}
        <span className="number">{timecode(tell.at, true)}</span>
      </div>
      <TellBody
        {...{ tell, data, runs, dismiss }}
        jump={(time) => {
          close()
          jump(time)
        }}
      />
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
