import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { AlertCircle, ArrowUpRight, Scale, ScanFace, UserRoundSearch, X } from 'lucide-react'
import { atTime, exportData, sampleURL, timecode, urlFor, type Analysis } from './model'
import { AddTranscript } from './AddTranscript'
import { calmStretch, profile } from './baseline'
import { BaselineBar, useBaseline } from './BaselineBar'
import { analyseBehaviour, focusMask, type Focus, type Reading } from './behaviour'
import { ShiftDialog, ShiftMeter } from './Clusters'
import { combinations, type WindowSeconds } from './combinations'
import { ShortcutsDialog } from './Dialogs'
import { useDismissed } from './dismissed'
import { ExportMenu, type ExportItem } from './ExportMenu'
import { FocusBar, FocusDialog, useFocus } from './Focus'
import { Gaze } from './GazeTrail'
import { Monitor } from './Graph'
import { holderOf, keyAction } from './keys'
import { MomentPanel } from './MomentPanel'
import { Overlay } from './Overlay'
import { isKnown, PeopleBar, usePeople } from './People'
import { savedTime, saveTime } from './place'
import { findQuestions, reactions, type Reaction } from './questions'
import {
  customHighlight,
  customRange,
  highlights,
  reelEdits,
  restoreReel,
  retime,
  type CustomClip,
  type Highlight,
  type ReelDraft,
} from './reel'
import { ReelDialog } from './ReelDialog'
import { Review, type ReviewTab } from './Review'
import { scoreRisk, type Moment } from './risk'
import { RiskDialog, RiskMeter } from './RiskMeter'
import { Roll } from './Roll'
import { saveCase } from './saveCase'
import { askedQuestions } from './seat'
import { SpotTheTell } from './SpotTheTell'
import { TellDetails, TellOverlay } from './TellReview'
import { filterTells, findTells, type Tell } from './tells'
import { Transport } from './Transport'
import { useDock, useWide } from './useDock'
import { useReelEdits } from './useReelEdits'
import { Verdict } from './Verdict'

const noTranscript = /^(Transcript unavailable|Add OPENAI_API_KEY)/

export function Player({
  data,
  game,
  closeGame,
  hasKey,
  reload,
}: {
  data: Analysis
  game: boolean
  closeGame: () => void
  hasKey: boolean
  reload: () => void
}) {
  const { report, signals } = data
  const { frames } = signals
  const video = useRef<HTMLVideoElement>(null)
  const screen = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const { docked, undock } = useDock(stage)
  const wide = useWide()
  const [left] = useState(() => savedTime(report.id, report.duration))
  const resume = useRef(left ?? report.startAt)
  const [time, setTime] = useState(resume.current)
  // The overlay waits for its frame, so it never floats on a blank screen.
  const [seen, setSeen] = useState(left == null)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [rate, setRate] = useState(1)
  const [overlay, toggleOverlay] = useState(true)
  const [full, setFull] = useState(false)
  const [captions, showCaptions] = useState(false)
  const saved = useReelEdits(report.id, data.reelEdits)
  const [reel, setReel] = useState<{
    initial: Highlight[]
    draft: ReelDraft
    playhead: number
    create: boolean
  } | null>(null)
  const [error, setError] = useState('')
  const [preparing, setPreparing] = useState(false)
  const [tab, setTab] = useState<ReviewTab>(report.questions?.length ? 'Questions' : 'Tells')
  const [shiftDetail, inspectShifts] = useState<Reading | null | undefined>(undefined)
  const [tellFilter, setTellFilter] = useState('All tells')
  const [selectedTell, setTell] = useState<Tell | null>(null)
  const stop = useRef<number | null>(null)
  const [minimum, setMinimum] = useState(2)
  const current = atTime(frames, time)
  const nativeURL = report.videoId
    ? 'https://www.youtube.com/watch?v=' + report.videoId
    : report.id === 'sample'
      ? sampleURL
      : undefined

  useEffect(() => {
    if (game) {
      stop.current = null
      video.current?.pause()
    }
  }, [game])

  const seek = useCallback(
    (target: number) => {
      if (!video.current) return
      stop.current = null
      const t = Math.max(0, Math.min(target, report.duration))
      setTime(t)
      video.current.currentTime = t
    },
    [report.duration],
  )

  // The video docks beside the lists once it leaves the page, so a jump never
  // has to scroll back up to show the frame.
  const jump = useCallback(
    (target: number) => {
      video.current?.pause()
      seek(target)
    },
    [seek],
  )

  // A saved focus comes back with the page. Keep the playhead where it was
  // left, unless that shows someone else.
  const restore = useCallback(
    (saved: Focus) => {
      const at = atTime(frames, resume.current)
      if (left != null && saved.ranges.some(([a, b]) => a <= at && at < b)) return
      resume.current = saved.examples[0]
      seek(resume.current)
    },
    [frames, seek, left],
  )
  const control = useFocus(data, jump, restore)
  const { focus, skip } = control
  const cast = usePeople(data)
  const mask = useMemo(() => focusMask(frames.length, focus), [focus, frames])
  const turns = report.speakerTurns ?? report.transcript
  const baseline = useBaseline(report)
  const behaviour = useMemo(
    () => analyseBehaviour(frames, turns, mask, data.landmarks, signals.points, baseline.range),
    [data, mask, frames, turns, signals, baseline.range],
  )
  const usual = useMemo(
    () => baseline.range && profile(frames, behaviour.runs, baseline.range),
    [baseline.range, frames, behaviour],
  )
  const filtered = useMemo(
    () =>
      focus
        ? {
            ...report,
            moments: report.moments.filter((m) => mask[atTime(frames, m.start)]),
          }
        : report,
    [report, focus, mask, frames],
  )
  const displayFrames = useMemo(
    () =>
      focus
        ? frames.map((f, i) => (mask[i] ? f : ([f[0], null, null, null, null, 1] as typeof f)))
        : frames,
    [focus, frames, mask],
  )
  const clusters = useMemo(
    () => behaviour.clusters.filter((c) => c.reading.count! >= minimum),
    [behaviour, minimum],
  )
  const found = useMemo(
    () =>
      findTells(
        frames,
        behaviour.runs,
        report.answers ?? [],
        report.transcript,
        turns,
        data.eyes,
        data,
        mask,
      ),
    [behaviour, frames, report, turns, data, mask],
  )
  const { tells, count: hidden, dismiss, restore: restoreTells } = useDismissed(report.id, found)
  const [seconds, changeWindow] = useState<WindowSeconds>(data.reelEdits?.windowSeconds ?? 2)
  const combos = useMemo(
    () => combinations(tells, frames, behaviour.runs, seconds),
    [tells, frames, behaviour, seconds],
  )
  const risk = useMemo(
    () => scoreRisk(frames, behaviour, tells, seconds),
    [frames, behaviour, tells, seconds],
  )
  const asked = useMemo(
    () =>
      report.questions?.length
        ? askedQuestions(report.questions, report.transcript, report.duration)
        : findQuestions(report.transcript, turns),
    [report, turns],
  )
  const questions = useMemo(
    () => reactions(asked, tells, frames, risk, behaviour.readings, usual),
    [asked, tells, frames, risk, behaviour, usual],
  )
  const [scoreFrame, viewScore] = useState<number | null>(null)
  const [help, showHelp] = useState(false)
  const explain = () => {
    stop.current = null
    video.current?.pause()
    viewScore(current)
  }
  const selected = useMemo(() => filterTells(tells, tellFilter), [tells, tellFilter])
  const choose = useCallback((name: string) => {
    setTab('Tells')
    setTellFilter(name)
  }, [])
  const visibleTells = tab === 'Tells' ? selected : tells
  const activeTell = visibleTells
    .filter(
      (t) =>
        t.start <= time &&
        time <= t.end + 0.65 &&
        (t.group === 'Words' ||
          (behaviour.runs[current] !== 0 &&
            behaviour.runs[atTime(frames, t.at + 0.0001)] === behaviour.runs[current])),
    )
    .sort((a, b) => Number(!!b.word) - Number(!!a.word) || Math.abs(a.at - time) - Math.abs(b.at - time))[0]
  // Details stay open while the playhead is still on the moment.
  const openTell =
    selectedTell && time > selectedTell.start - 1.2 && time < selectedTell.end + 1.2
      ? selectedTell
      : undefined
  const pick = useCallback(
    (tell: Tell) => {
      setTell(tell)
      jump(tell.at + 0.0001)
    },
    [jump],
  )
  const showTell = useCallback(
    (tell: Tell) => {
      video.current?.pause()
      setTell(tell)
      if (wide) jump(tell.at + 0.0001)
      else setDetails(tell)
    },
    [jump, wide],
  )
  const [details, setDetails] = useState<Tell | null>(null)
  const drop = useCallback(
    (tell: Tell) => {
      dismiss(tell)
      setTell(null)
      setDetails(null)
    },
    [dismiss],
  )

  const playSpan = useCallback(
    (start: number, end: number, message: string) => {
      const v = video.current
      if (!v) return
      jump(start)
      stop.current = end
      void v.play().catch(() => {
        stop.current = null
        setError(message)
      })
    },
    [jump],
  )
  const replay = useCallback(
    (moment: Moment) => {
      const index = atTime(frames, moment.at + 0.0001)
      const span = skip ? focus?.ranges.find(([a, b]) => a <= index && index < b) : null
      playSpan(
        Math.max(0, moment.start - 0.85, span ? frames[span[0]][0] + 0.0001 : 0),
        Math.min(report.duration, moment.end + 0.95, span ? frames[span[1] - 1][0] : Infinity),
        'Couldn’t replay this moment.',
      )
    },
    [focus, skip, frames, report.duration, playSpan],
  )
  const replayTell = useCallback(
    (tell: Tell) => {
      setTell(tell)
      replay(tell)
    },
    [replay],
  )
  // Long questions start near their last words. The reaction is the point.
  const ask = useCallback(
    (q: Reaction) => playSpan(Math.max(q.start, q.end - 6), q.until, 'Couldn’t play this question.'),
    [playSpan],
  )
  const reading = behaviour.readings[current]
  const inspectReading = useCallback((r: Reading | null) => {
    video.current?.pause()
    inspectShifts(r)
  }, [])
  useEffect(() => {
    const v = video.current
    if (!v || !playing || v.seeking) return
    if (stop.current != null && time >= stop.current) {
      const end = stop.current
      v.pause()
      seek(end)
      return
    }
    if (stop.current != null || !focus || !skip || mask[current]) return
    const next = focus.ranges.find(([start]) => start > current)
    if (next) seek(frames[next[0]][0] + 0.0001)
    else {
      v.pause()
      seek(frames[focus.ranges.at(-1)![1] - 1][0] + 0.0001)
    }
  }, [current, focus, skip, mask, playing, seek, frames, time])

  const toggle = useCallback(() => {
    stop.current = null
    const v = video.current
    if (!v) return
    if (v.paused) {
      if (focus && skip && atTime(frames, v.currentTime) >= focus.ranges.at(-1)![1] - 1)
        seek(frames[focus.ranges[0][0]][0] + 0.0001)
      else if (v.ended || v.currentTime >= report.duration) v.currentTime = 0
      void v.play().catch(() => setError('Playback failed. Reload this analysis to try again.'))
    } else v.pause()
  }, [report.duration, focus, skip, seek, frames])

  const step = useCallback(
    (n: number) => {
      const v = video.current
      if (!v) return
      v.pause()
      const index = Math.max(0, Math.min(frames.length - 1, atTime(frames, v.currentTime) + n))
      const t = frames[index][0]
      const next = frames[index + 1]?.[0] || report.duration
      seek(t + Math.min(0.001, (next - t) / 2))
    },
    [frames, report.duration, seek],
  )

  function mute() {
    video.current!.muted = !muted
    setMuted(!muted)
  }

  function nextTell(by: number) {
    // Leave a little slack so P steps back from the tell on screen.
    const later = visibleTells.find((t) => t.at > time + 0.05)
    const earlier = visibleTells.findLast((t) => t.at < time - (playing ? 0.9 : 0.05))
    const target = by > 0 ? later : earlier
    if (target) pick(target)
  }

  function fullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen()
    else if (screen.current?.requestFullscreen) void screen.current.requestFullscreen()
    else
      (
        video.current as HTMLVideoElement & { webkitEnterFullscreen?: () => void }
      )?.webkitEnterFullscreen?.()
  }

  const clicked = useRef(false)
  const press = useEffectEvent((e: KeyboardEvent) => {
    if (e.key === 'Tab') clicked.current = false
    if (e.altKey || e.metaKey || e.ctrlKey || document.querySelector('dialog[open]')) return
    const action = keyAction(e.key, e.shiftKey, holderOf(e.target, clicked.current))
    if (!action) return
    e.preventDefault()
    // A clicked button would otherwise fire again when Space comes back up.
    if (e.key === ' ' && e.target instanceof HTMLElement) e.target.blur()
    switch (action.do) {
      case 'toggle':
        return toggle()
      case 'skip':
        return seek(video.current!.currentTime + action.by)
      case 'frame':
        return step(action.by)
      case 'tell':
        return nextTell(action.by)
      case 'mute':
        return mute()
      case 'captions':
        return showCaptions(!captions && !!report.transcript.length)
      case 'overlays':
        return toggleOverlay(!overlay)
      case 'fullscreen':
        return fullscreen()
      case 'help':
        return showHelp(true)
    }
  })
  useEffect(() => {
    const change = () => setFull(Boolean(document.fullscreenElement))
    const pointer = () => (clicked.current = true)
    const key = (e: KeyboardEvent) => press(e)
    window.addEventListener('keydown', key)
    window.addEventListener('pointerdown', pointer, true)
    document.addEventListener('fullscreenchange', change)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('pointerdown', pointer, true)
      document.removeEventListener('fullscreenchange', change)
    }
  }, [])

  useEffect(() => {
    const v = video.current!
    if (!playing || !v.requestVideoFrameCallback) return
    let id = 0
    const sync: VideoFrameRequestCallback = (_, frame) => {
      if (!v.seeking && !v.paused) setTime(frame.mediaTime)
      id = v.requestVideoFrameCallback(sync)
    }
    id = v.requestVideoFrameCallback(sync)
    return () => v.cancelVideoFrameCallback(id)
  }, [playing])

  const latest = useRef(time)
  latest.current = time
  useEffect(() => {
    if (!playing) saveTime(report.id, time)
  }, [playing, time, report.id])
  useEffect(() => {
    const keep = () => saveTime(report.id, latest.current)
    window.addEventListener('pagehide', keep)
    return () => {
      window.removeEventListener('pagehide', keep)
      keep()
    }
  }, [report.id])

  // Open the picker, optionally with saved clips already chosen for export.
  function openReel({ create = false, clips: wanted }: { create?: boolean; clips?: CustomClip[] } = {}) {
    stop.current = null
    video.current?.pause()
    const initial = highlights(data, risk, behaviour, focus)
    let draft = restoreReel(initial, saved.edits, data, risk, behaviour)
    if (wanted) {
      // Reopen the same Short without duplicating clips or losing trims.
      const ids = new Set(wanted.map((item) => item.id))
      const belongs = (clip: Highlight) => !!clip.customId && ids.has(clip.customId)
      const existing = draft.clips.filter(belongs)
      const title = existing[0]?.title ?? wanted[0].title
      const clips =
        existing.length === wanted.length
          ? draft.clips
          : [
              ...wanted.map(
                (item) =>
                  existing.find((c) => c.customId === item.id) ??
                  customHighlight({ ...item, title }, data, risk, behaviour),
              ),
              ...draft.clips.filter((c) => !belongs(c)),
            ]
      draft = {
        ...draft,
        clips,
        chosen: clips.map(belongs),
        // Shorts are vertical. A plain clip keeps the format last used.
        vertical: draft.vertical || wanted.some((item) => !!item.part),
        separate: false,
      }
      saved.save(reelEdits(initial, draft, seconds))
    }
    setReel({
      initial,
      draft,
      playhead: video.current?.currentTime ?? time,
      create,
    })
  }

  function makeClip(moment: Moment, title: string) {
    try {
      const start = Math.max(0, moment.start - 1.5)
      const end = Math.min(report.duration, Math.max(moment.end + 1.5, start + 3))
      const range = customRange(start, end, report.duration)
      openReel({
        clips: [{ id: 'tell-' + range.startFrame, title: title.slice(0, 80), ...range, selected: true }],
      })
    } catch (e) {
      setError((e as Error).message)
    }
  }

  function openTab(name: ReviewTab) {
    video.current?.pause()
    setTab(name)
    requestAnimationFrame(() => document.querySelector('.review')?.scrollIntoView({ block: 'start' }))
  }

  async function printCase() {
    video.current?.pause()
    setPreparing(true)
    try {
      await saveCase(data, { risk, tells, questions, usual, baseline: baseline.range, focused: !!focus })
    } catch {
      setError('Couldn’t build the case file. Try again.')
    } finally {
      setPreparing(false)
    }
  }

  const save = (kind: 'report' | 'frames' | 'text') =>
    exportData(data, kind, behaviour, focus, mask, tells, risk, questions, {
      windowSeconds: seconds,
      items: combos,
    })
  const spoken = report.transcript.length > 0
  const exports: ExportItem[] = [
    { label: 'Highlight reel', kind: 'MP4', act: () => openReel(), disabled: control.busy },
    {
      label: 'New highlight',
      kind: timecode(time),
      act: () => openReel({ create: true }),
      disabled: control.busy || report.duration < 1,
    },
    ...(spoken
      ? [
          { label: 'Find Shorts', kind: '9:16', act: () => openTab('Shorts') },
          { label: 'Contradictions', kind: '9:16', act: () => openTab('Contradictions') },
        ]
      : []),
    { label: 'Case file', kind: 'HTML', act: () => void printCase(), disabled: control.busy },
    { label: 'Analysis report', kind: 'JSON', act: () => save('report') },
    { label: 'Frame data', kind: 'CSV', act: () => save('frames') },
    ...(spoken ? [{ label: 'Transcript', kind: 'TXT', act: () => save('text') }] : []),
  ]
  const caption = captions ? report.transcript.find((s) => s.start <= time && s.end > time)?.text : null
  const driver = risk.scores[current] > 0 ? risk.drivers[current] : undefined
  const band = driver && driver.tells.length > 1 ? momentSpan(driver.tells) : null
  return (
    <main>
      <div className="video-heading">
        <div className="title-wrap">
          <h1 title={report.title}>{report.title}</h1>
          {nativeURL && (
            <a
              title="Open original video"
              aria-label="Open original video"
              href={nativeURL}
              target="_blank"
              rel="noreferrer"
            >
              <ArrowUpRight size={18} />
            </a>
          )}
          <span className="channel">{report.channel}</span>
        </div>
        <div className="actions">
          <button
            className="focus-button"
            aria-label="Focus on a person"
            aria-pressed={!!focus}
            title="Focus on a person"
            onClick={() => {
              video.current?.pause()
              control.edit()
            }}
          >
            <UserRoundSearch size={18} />
            <span>Focus</span>
          </button>
          <button
            className="focus-button"
            aria-label="Set a baseline"
            aria-pressed={!!baseline.range}
            title="Compare with how they normally behave"
            onClick={() => {
              video.current?.pause()
              baseline.edit(!baseline.editing)
            }}
          >
            <Scale size={18} />
            <span>Baseline</span>
          </button>
          <button
            aria-label="Overlays"
            title="Overlays (O)"
            className="overlay-switch"
            aria-pressed={overlay}
            onClick={() => toggleOverlay(!overlay)}
          >
            <ScanFace size={17} />
            <span>Overlays</span>
            <span className="switch" />
          </button>
          <ExportMenu items={exports} busy={preparing} />
        </div>
      </div>
      {report.warnings.map((w) =>
        !spoken && noTranscript.test(w) ? (
          <AddTranscript key={w} id={report.id} hasKey={hasKey} done={reload}>
            {'This analysis has no transcript, so it can’t find word tells' +
              (report.questions?.length ? ' or Shorts.' : ', questions or Shorts.')}
          </AddTranscript>
        ) : (
          <p className="warning" key={w}>
            <AlertCircle size={16} />
            {w}
          </p>
        ),
      )}
      <div className="scopes">
        <PeopleBar data={data} cast={cast} control={control} current={current} />
        <FocusBar
          control={control}
          data={data}
          current={current}
          known={!!focus && isKnown(cast.people, atTime(frames, focus.examples[0]))}
          jump={jump}
        />
        <BaselineBar
          control={baseline}
          duration={report.duration}
          now={() => time}
          suggest={() => {
            const found = calmStretch(frames, behaviour, tells)
            if (found) jump(found.start + 0.0001)
            return found
          }}
          play={(range) => playSpan(range.start, range.end, 'Couldn’t play the baseline.')}
          follow={focus ? undefined : (at) => void control.apply(at.toFixed(3), true)}
        />
      </div>
      {control.open && <FocusDialog control={control} time={time} />}
      {!!report.questions?.length && (
        <Verdict id={report.id} items={questions} play={ask} inspect={showTell} />
      )}
      <div className="hero">
        <Monitor frames={displayFrames} current={current} seek={seek} reading={reading} />
        <div ref={stage} className="stage">
          <div ref={screen} className={docked && !full ? 'screen docked' : 'screen'}>
            <video
              ref={video}
              // The still shows the opening frame, which isn’t where a reload picks up.
              poster={report.poster && left == null ? urlFor(report.id, 'poster.jpg') : undefined}
              src={urlFor(report.id, 'video.mp4')}
              playsInline
              preload="auto"
              onLoadedMetadata={() => seek(resume.current)}
              onClick={toggle}
              onDoubleClick={fullscreen}
              onPlaying={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onTimeUpdate={(e) => {
                const v = e.currentTarget
                if (!('requestVideoFrameCallback' in v) || v.paused) setTime(v.currentTime)
              }}
              onSeeked={(e) => {
                setSeen(true)
                setTime(e.currentTarget.currentTime)
              }}
              onError={() => setError('This browser couldn’t play the video.')}
            />
            {overlay && seen && (
              <>
                {!!mask[current] && <Overlay {...{ data, current }} />}
                <RiskMeter value={risk.scores[current]} explain={explain} />
                <div className="meters">
                  <ShiftMeter reading={reading} explain={() => inspectReading(reading)} />
                  {activeTell && <TellOverlay tell={activeTell} inspect={showTell} />}
                </div>
              </>
            )}
            {caption && (
              <div className="subtitle">
                <span>{caption}</span>
              </div>
            )}
            {error && <div className="video-error">{error}</div>}
            <Transport
              {...{ playing, time, muted, rate, full, toggle, step, mute, showCaptions, fullscreen }}
              duration={report.duration}
              frame={current}
              frames={frames.length}
              captions={spoken ? captions : null}
              setRate={(n) => {
                video.current!.playbackRate = n
                setRate(n)
              }}
            />
            {full && (
              <input
                className="fullscreen-scrub"
                aria-label="Seek full screen"
                type="range"
                min="0"
                max={report.duration}
                step="any"
                value={time}
                onChange={(e) => seek(+e.target.value)}
              />
            )}
            {docked && !full && (
              <button className="undock" aria-label="Close the small player" title="Close" onClick={undock}>
                <X size={16} />
              </button>
            )}
          </div>
        </div>
      </div>
      <Roll
        {...{
          data,
          time,
          playing,
          seek,
          jump,
          pick,
          ask,
          replay,
          focus,
          tells,
          choose,
          risk,
          questions,
          band,
        }}
        baseline={baseline.range}
        filter={tab === 'Tells' ? tellFilter : 'All tells'}
        active={openTell ?? activeTell}
        change={changeWindow}
      />
      <div className="bench">
        <Review
          report={filtered}
          makeShort={(clips) => openReel({ clips })}
          savedClips={saved.edits?.custom}
          playPassage={(s) => playSpan(s.start, s.end, 'Couldn’t play this quote.')}
          {...{
            tells,
            selected,
            activeTell,
            tellFilter,
            setTellFilter,
            pick,
            questions,
            ask,
            frames,
            risk,
          }}
          active={openTell ?? activeTell}
          showTell={showTell}
          replay={replayTell}
          hidden={hidden}
          restore={restoreTells}
          clusters={clusters}
          minimum={minimum}
          setMinimum={setMinimum}
          inspect={inspectReading}
          time={
            tab === 'Transcript'
              ? (report.transcript.find((s) => s.start <= time && s.end > time)?.start ?? -1)
              : time
          }
          seek={jump}
          tab={tab}
          setTab={setTab}
        />
        <aside className="side">
          <div className={docked ? 'side-stick docked' : 'side-stick'}>
            <MomentPanel
              {...{ data, risk, current, time, tells, combos, jump, replay, makeClip, hasKey }}
              runs={behaviour.runs}
              shifts={reading?.count ?? 0}
              open={openTell}
              usual={usual}
              setBaseline={() => {
                video.current?.pause()
                baseline.edit(true)
                scrollTo({ top: 0, behavior: 'smooth' })
              }}
              inspect={(tell) => (tell ? pick(tell) : setTell(null))}
              dismiss={drop}
            />
            <Gaze {...{ data, current, tells, jump }} runs={behaviour.runs} />
          </div>
        </aside>
      </div>
      {help && <ShortcutsDialog close={() => showHelp(false)} />}
      {reel && (
        <ReelDialog
          initial={reel.initial}
          playhead={reel.playhead}
          create={reel.create}
          makeClip={(item) => customHighlight(item, data, risk, behaviour)}
          draft={reel.draft}
          saved={saved}
          seconds={seconds}
          report={report}
          trim={(clip, edge, time) => retime(clip, edge, time, data, risk, behaviour)}
          close={() => setReel(null)}
        />
      )}
      {scoreFrame !== null && (
        <RiskDialog
          {...{ frames, risk, replay }}
          inspect={showTell}
          current={scoreFrame}
          shifts={behaviour.readings[scoreFrame]?.count ?? 0}
          close={() => viewScore(null)}
        />
      )}
      {game && !control.busy && (
        <SpotTheTell
          data={data}
          tells={tells}
          runs={behaviour.runs}
          close={closeGame}
          review={(tell) => {
            closeGame()
            choose('All tells')
            toggleOverlay(true)
            pick(tell)
          }}
        />
      )}
      {details && (
        <TellDetails
          tell={details}
          data={data}
          runs={behaviour.runs}
          jump={jump}
          close={() => setDetails(null)}
          replay={replayTell}
          dismiss={drop}
        />
      )}
      {shiftDetail !== undefined && (
        <ShiftDialog
          reading={shiftDetail}
          close={() => inspectShifts(undefined)}
          behaviour={behaviour}
          focusedOut={!mask[current] && !shiftDetail}
        />
      )}
      {report.id === 'sample' && (
        <p className="attribution">
          Sample excerpt from <a href={sampleURL}>PRISM: Snowden Interview</a> © 2013 Praxis Films / Laura
          Poitras. Trimmed and re-encoded under{' '}
          <a href="https://creativecommons.org/licenses/by-sa/3.0/">CC BY-SA 3.0</a>.
        </p>
      )}
    </main>
  )
}

function momentSpan(tells: Tell[]) {
  return { start: Math.min(...tells.map((t) => t.start)), end: Math.max(...tells.map((t) => t.end)) }
}
