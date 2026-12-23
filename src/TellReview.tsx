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
  Quote,
  ScanFace,
  RotateCcw,
} from 'lucide-react'
import { FeatureFrames } from './FeatureFrames'
import { Dialog } from './Dialogs'
import { excerpt } from './behaviour'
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
) as Record<TellGroup, { icon: typeof Eye; colour: string; ink: string }>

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
              <span className="tell-type" style={{ color: spec.ink }}>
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
      <div className="tell-type" style={{ color: spec.ink }}>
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
