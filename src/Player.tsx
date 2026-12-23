import { useCallback, useEffect, useEffectEvent, useRef, useState, useMemo } from 'react'
import {
  ArrowUpRight,
  Captions,
  ChartNoAxesCombined,
  ChevronDown,
  Download,
  Maximize,
  Minimize,
  Pause,
  Play,
  ScanFace,
  StepBack,
  StepForward,
  Volume2,
  VolumeX,
  AlertCircle,
  UserRoundSearch,
} from 'lucide-react'
import { atTime, exportData, sampleURL, timecode, urlFor, type Analysis } from './model'
import { AddTranscript } from './AddTranscript'
import { SpotTheTell } from './SpotTheTell'
import { Combinations } from './CombinationChart'
import { combinations, type WindowSeconds } from './combinations'
import { RiskChart, RiskDialog, RiskMeter } from './RiskChart'
import { ReelDialog } from './ReelDialog'
import { useReelEdits } from './useReelEdits'
import {
  customHighlight,
  highlights,
  reelEdits,
  restoreReel,
  retime,
  type CustomClip,
  type Highlight,
  type ReelDraft,
} from './reel'
import { scoreRisk } from './risk'
import { Charts } from './Charts'
import { Monitor } from './Graph'
import { Overlay } from './Overlay'
import { Timeline } from './Timeline'
import { holderOf, keyAction } from './keys'
import { savedTime, saveTime } from './place'
import { ShortcutsDialog } from './Dialogs'
import { filterTells, findTells, type Tell } from './tells'
import { TellOverlay, TellDetails } from './TellReview'
import { Review, type ReviewTab } from './Review'
import { FocusDialog, FocusBar, useFocus } from './Focus'
import { ShiftDialog, ShiftMeter } from './Clusters'
import { analyseBehaviour, focusMask, type Focus, type Reading } from './behaviour'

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
  const [left] = useState(() => savedTime(report.id, report.duration))
  const resume = useRef(left ?? report.startAt)
  const [time, setTime] = useState(resume.current)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [rate, setRate] = useState(1)
  const [overlay, toggleOverlay] = useState(true)
  const [charts, toggleCharts] = useState(true)
  const [full, setFull] = useState(false)
  const [captions, showCaptions] = useState(false)
  const saved = useReelEdits(report.id, data.reelEdits)
  const [reel, setReel] = useState<{
    initial: Highlight[]
    draft: ReelDraft
    playhead: number
    create: boolean
  } | null>(null)
  const [menu, setMenu] = useState(false)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<ReviewTab>('Tells')
  const [shiftDetail, inspect] = useState<Reading | null | undefined>(undefined)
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

  const jump = useCallback(
    (target: number) => {
      video.current?.pause()
      seek(target)
      const rect = screen.current?.getBoundingClientRect()
      if (rect && (rect.top < 0 || rect.bottom > window.innerHeight)) {
        screen.current?.scrollIntoView({ block: 'center' })
      }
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
  const mask = useMemo(() => focusMask(frames.length, focus), [focus, frames])
  const behaviour = useMemo(
    () =>
      analyseBehaviour(
        frames,
        report.speakerTurns ?? report.transcript,
        mask,
        data.landmarks,
        signals.points,
      ),
    [data, mask, frames, report, signals],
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
  const tells = useMemo(
    () =>
      findTells(
        frames,
        behaviour.runs,
        report.answers ?? [],
        report.transcript,
        report.speakerTurns ?? report.transcript,
        data.eyes,
        data,
        mask,
      ),
    [behaviour, frames, report, data, mask],
  )
  const [seconds, changeWindow] = useState<WindowSeconds>(data.reelEdits?.windowSeconds ?? 2)
  const combos = useMemo(
    () => combinations(tells, frames, behaviour.runs, seconds),
    [tells, frames, behaviour, seconds],
  )
  const risk = useMemo(
    () => scoreRisk(frames, behaviour, tells, seconds),
    [frames, behaviour, tells, seconds],
  )
  const [scoreFrame, viewScore] = useState<number | null>(null)
  const [help, showHelp] = useState(false)
  const explain = () => {
    stop.current = null
    video.current?.pause()
    viewScore(current)
  }
  const selected = useMemo(() => filterTells(tells, tellFilter), [tells, tellFilter])
  const chartFilter = useCallback((name: string) => {
    setTab('Tells')
    setTellFilter(name)
  }, [])
  const seekCombination = useCallback(
    (t: number) => {
      video.current?.pause()
      seek(t)
    },
    [seek],
  )
  const visibleTells = tab === 'Tells' ? selected : tells
  const activeTell = visibleTells
    .filter(
      (t) =>
        t.start <= time &&
        time <= t.end + 0.65 &&
        behaviour.runs[current] !== 0 &&
        behaviour.runs[atTime(frames, t.at + 0.0001)] === behaviour.runs[current],
    )
    .sort((a, b) => Number(!!b.word) - Number(!!a.word) || Math.abs(a.at - time) - Math.abs(b.at - time))[0]
  const showTell = useCallback((tell: Tell) => {
    stop.current = null
    video.current?.pause()
    setTell(tell)
  }, [])
  const replay = useCallback(
    (tell: Pick<Tell, 'at' | 'start' | 'end'>) => {
      const v = video.current
      if (!v) return
      const index = atTime(frames, tell.at + 0.0001)
      const span = skip ? focus?.ranges.find(([a, b]) => a <= index && index < b) : null
      const start = Math.max(0, tell.start - 0.85, span ? frames[span[0]][0] + 0.0001 : 0)
      const end = Math.min(report.duration, tell.end + 0.95, span ? frames[span[1] - 1][0] : Infinity)
      jump(start)
      stop.current = end
      void v.play().catch(() => {
        stop.current = null
        setError('Couldn’t replay this moment.')
      })
    },
    [focus, skip, frames, report.duration, jump],
  )
  const reading = behaviour.readings[current]
  const inspectReading = useCallback((r: Reading | null) => {
    video.current?.pause()
    inspect(r)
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
    if (target) jump(target.at + 0.0001)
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

  function openReel(create: boolean, short?: CustomClip[]) {
    setMenu(false)
    stop.current = null
    video.current?.pause()
    const initial = highlights(data, risk, behaviour, focus)
    let draft = restoreReel(initial, saved.edits, data, risk, behaviour)
    if (short) {
      // Reopen the same Short without duplicating clips or losing trims.
      const ids = new Set(short.map((item) => item.id))
      const belongs = (clip: Highlight) => !!clip.customId && ids.has(clip.customId)
      const existing = draft.clips.filter(belongs)
      const title = existing[0]?.title ?? short[0].title
      const clips =
        existing.length === short.length
          ? draft.clips
          : [
              ...short.map(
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
        vertical: true,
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

  function fullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen()
    else if (screen.current?.requestFullscreen) void screen.current.requestFullscreen()
    else
      (
        video.current as HTMLVideoElement & { webkitEnterFullscreen?: () => void }
      )?.webkitEnterFullscreen?.()
  }
  const caption = captions ? report.transcript.find((s) => s.start <= time && s.end > time)?.text : null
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
            className="chart-toggle"
            aria-label="Charts"
            title="Charts"
            aria-pressed={charts}
            onClick={() => toggleCharts(!charts)}
          >
            <ChartNoAxesCombined size={18} />
            <span>Charts</span>
          </button>
          <button
            aria-label="Overlays"
            className="overlay-switch"
            aria-pressed={overlay}
            onClick={() => toggleOverlay(!overlay)}
          >
            <ScanFace size={17} />
            <span>Overlays</span>
            <span className="switch" />
          </button>
          <div
            className="popup-anchor"
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) setMenu(false)
            }}
          >
            <button
              className="export"
              aria-label="Export analysis"
              onClick={() => setMenu(!menu)}
              aria-expanded={menu}
            >
              <Download size={16} />
              <span>Export</span>
              <ChevronDown size={14} />
            </button>
            {menu && (
              <div className="popup">
                <button disabled={control.busy} onClick={() => openReel(false)}>
                  Highlight reel <small>MP4</small>
                </button>
                {!!report.transcript.length &&
                  (['Shorts', 'Contradictions'] as const).map((name) => (
                    <button
                      key={name}
                      onClick={() => {
                        setMenu(false)
                        video.current?.pause()
                        setTab(name)
                        requestAnimationFrame(() =>
                          document.querySelector('.review')?.scrollIntoView({ block: 'start' }),
                        )
                      }}
                    >
                      {name === 'Shorts' ? 'Find Shorts' : name} <small>9:16</small>
                    </button>
                  ))}
                <button disabled={control.busy || report.duration < 1} onClick={() => openReel(true)}>
                  New highlight <small>{timecode(time)}</small>
                </button>
                <button
                  onClick={() => {
                    exportData(data, 'report', behaviour, focus, mask, tells, risk, {
                      windowSeconds: seconds,
                      items: combos,
                    })
                    setMenu(false)
                  }}
                >
                  Analysis report <small>JSON</small>
                </button>
                <button
                  onClick={() => {
                    exportData(data, 'frames', behaviour, focus, mask, tells, risk)
                    setMenu(false)
                  }}
                >
                  Frame data <small>CSV</small>
                </button>
                {!!report.transcript.length && (
                  <button
                    onClick={() => {
                      exportData(data, 'text', behaviour, focus, mask, tells, risk)
                      setMenu(false)
                    }}
                  >
                    Transcript <small>TXT</small>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      {report.warnings.map((w) =>
        !report.transcript.length && /^(Transcript unavailable|Add OPENAI_API_KEY)/.test(w) ? (
          <AddTranscript key={w} id={report.id} hasKey={hasKey} done={reload}>
            This analysis has no transcript, so it can’t find word tells, questions or Shorts.
          </AddTranscript>
        ) : (
          <p className="warning" key={w}>
            <AlertCircle size={16} />
            {w}
          </p>
        ),
      )}
      <FocusBar control={control} data={data} current={current} jump={jump} />
      {control.open && <FocusDialog control={control} time={time} />}
      <div className="console">
        <Monitor frames={displayFrames} current={current} seek={seek} reading={reading} />
        <div ref={screen} className="screen">
          <video
            ref={video}
            poster={report.poster ? urlFor(report.id, 'poster.jpg') : undefined}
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
            onSeeked={(e) => setTime(e.currentTarget.currentTime)}
            onError={() => setError('This browser couldn’t play the video.')}
          />
          {overlay && (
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
          <div className="transport">
            <button
              className="play"
              onClick={toggle}
              aria-label={playing ? 'Pause' : 'Play'}
              title={playing ? 'Pause (Space)' : 'Play (Space)'}
            >
              {playing ? <Pause size={19} fill="currentColor" /> : <Play size={19} fill="currentColor" />}
            </button>
            <button aria-label="Previous frame" title="Previous frame (,)" onClick={() => step(-1)}>
              <StepBack size={19} fill="currentColor" />
            </button>
            <button aria-label="Next frame" title="Next frame (.)" onClick={() => step(1)}>
              <StepForward size={19} fill="currentColor" />
            </button>
            <span className="time">
              <strong>{timecode(time)}</strong> / {timecode(report.duration)}
            </span>
            <span className="frame-no">
              Frame {String(current + 1).padStart(String(frames.length).length, '0')}
            </span>
            <span className="grow" />
            <button
              title={muted ? 'Unmute (M)' : 'Mute (M)'}
              aria-label={muted ? 'Unmute' : 'Mute'}
              onClick={mute}
            >
              {muted ? <VolumeX /> : <Volume2 />}
            </button>
            <label className="speed">
              {rate}×
              <select
                aria-label="Playback speed"
                value={rate}
                onChange={(e) => {
                  const n = +e.target.value
                  video.current!.playbackRate = n
                  setRate(n)
                }}
              >
                {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2].map((n) => (
                  <option value={n} key={n}>
                    {n}×
                  </option>
                ))}
              </select>
            </label>
            {report.transcript.length > 0 && (
              <button
                title="Captions (C)"
                aria-label="Captions"
                aria-pressed={captions}
                onClick={() => showCaptions(!captions)}
              >
                <Captions />
              </button>
            )}
            <button title="Full screen (F)" aria-label="Full screen" onClick={fullscreen}>
              {full ? <Minimize /> : <Maximize />}
            </button>
          </div>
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
        </div>
        <Timeline
          {...{ data, time, seek, focus }}
          tells={tab === 'Tells' ? selected : null}
          moments={filtered.moments}
          clusters={tab === 'Clusters' ? clusters : null}
        />
      </div>
      {charts && (
        <RiskChart
          {...{ frames, current, risk, explain, jump, replay }}
          duration={report.duration}
          change={changeWindow}
        />
      )}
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
      {charts && (
        <Charts
          {...{ data, current, tells, jump }}
          filter={tab === 'Tells' ? tellFilter : 'All tells'}
          selected={visibleTells}
          runs={behaviour.runs}
          choose={chartFilter}
        />
      )}
      {charts && (
        <Combinations
          items={combos}
          selected={visibleTells}
          time={time}
          duration={report.duration}
          seconds={seconds}
          change={changeWindow}
          seek={seekCombination}
          replay={replay}
          inspect={showTell}
        />
      )}
      <Review
        report={filtered}
        makeShort={(items) => openReel(false, items)}
        savedClips={saved.edits?.custom}
        playPassage={(s) => {
          jump(s.start)
          stop.current = s.end
          void video.current?.play().catch(() => {
            stop.current = null
            setError('Couldn’t play this quote.')
          })
        }}
        {...{ tells, selected, activeTell, tellFilter, setTellFilter, showTell, replay }}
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
      {game && !control.busy && (
        <SpotTheTell
          data={data}
          tells={tells}
          runs={behaviour.runs}
          close={closeGame}
          review={(tell) => {
            closeGame()
            chartFilter('All tells')
            toggleOverlay(true)
            jump(tell.at + 0.0001)
          }}
        />
      )}
      {selectedTell && (
        <TellDetails
          tell={selectedTell}
          data={data}
          runs={behaviour.runs}
          jump={jump}
          close={() => setTell(null)}
          replay={replay}
        />
      )}
      {shiftDetail !== undefined && (
        <ShiftDialog
          reading={shiftDetail}
          close={() => inspect(undefined)}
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
