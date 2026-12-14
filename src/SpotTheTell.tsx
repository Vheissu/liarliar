import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  CircleCheck,
  CircleX,
  Flame,
  Hand,
  Eye,
  ScanFace,
  Play,
  Pause,
  RotateCcw,
  Users,
} from 'lucide-react'
import { Dialog } from './Dialogs'
import { deal, gameClips, moves, replayZoom, tally, type Move, type Round } from './game'
import { atTime, timecode, urlFor, type Analysis } from './model'
import type { Tell } from './tells'
import './game.css'

type Props = {
  data: Analysis
  tells: Tell[]
  runs: Int32Array
  close: () => void
  review: (tell: Tell) => void
}

const icons = {
  shake: ScanFace,
  nod: ScanFace,
  gaze: Eye,
  burst: Eye,
  closure: Eye,
  lips: ScanFace,
  touch: Hand,
  shrug: Users,
  rhythm: Hand,
}

// Keep the centre of the feature clear so the replay doesn't obscure the movement.
function Target({
  data,
  current,
  answer,
  scale,
}: {
  data: Analysis
  current: number
  answer: Move
  scale: number
}) {
  if (answer === 'shrug' || answer === 'rhythm') return null
  const {
    landmarks,
    signals: { points },
    report,
  } = data
  const eyes = icons[answer] === Eye,
    lips = answer === 'lips'
  const ids = eyes ? [33, 263, 160, 153, 385, 373] : lips ? [61, 291, 0, 17] : [10, 152, 234, 454]
  const height = (1000 * report.height) / report.width
  if (ids.some((id) => !points.includes(id))) return null
  const coords = ids.map((id) => (current * points.length + points.indexOf(id)) * 2)
  if (coords.some((p) => !landmarks[p] || !landmarks[p + 1])) return null
  const xs = coords.map((p) => landmarks[p] / 10),
    ys = coords.map((p) => (landmarks[p + 1] * height) / 10000)
  const pad = Math.max(10, (Math.max(...xs) - Math.min(...xs)) * 0.13)
  const x = Math.min(...xs) - pad,
    y = Math.min(...ys) - pad
  const w = Math.max(...xs) - x + pad,
    h = Math.max(...ys) - y + pad
  const k = Math.min(16, w / 4, h / 3)
  return (
    <svg className="quiz-target" aria-hidden="true" viewBox={'0 0 1000 ' + height}>
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth={2 / scale}
        vectorEffect="non-scaling-stroke"
        d={`M${x} ${y + k} v${-k}h${k} M${x + w - k} ${y}h${k}v${k} M${x} ${y + h - k}v${k}h${k} M${x + w - k} ${y + h}h${k}v${-k}`}
      />
    </svg>
  )
}

type ClipProps = { data: Analysis; round: Round; revealed: boolean }
function ClipPlayer({ data, round, revealed }: ClipProps) {
  const ref = useRef<HTMLVideoElement>(null)
  const { start, end, tell } = round
  const [time, setTime] = useState(start)
  const [mode, setMode] = useState<'loading' | 'playing' | 'paused' | 'ended' | 'error'>('loading')
  const [replay, restart] = useState(0)
  const [wide, setWide] = useState(false)
  const [aspect, setAspect] = useState(16 / 9)
  const crop = useMemo(
    () =>
      revealed
        ? replayZoom(
            round.answer,
            data.landmarks,
            data.signals.points,
            atTime(data.signals.frames, start),
            atTime(data.signals.frames, end),
            data.report.width / data.report.height,
            aspect,
          )
        : null,
    [data, start, end, round.answer, revealed, aspect],
  )
  useLayoutEffect(() => {
    const viewer = ref.current!.parentElement!
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      if (height && width) setAspect(width / height)
    })
    observer.observe(viewer)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    const video = ref.current!
    let tick = 0,
      alive = true
    setMode('loading')
    setTime(start)
    const sample = () => {
      if (video.seeking) return
      if (video.currentTime >= end - 0.012) {
        video.pause()
        const stop = revealed ? tell.at : Math.max(start, end - 0.045)
        video.currentTime = stop
        setTime(stop)
        setMode('ended')
        return
      }
      setTime(video.currentTime)
      tick = requestAnimationFrame(sample)
    }
    function play() {
      if (!alive) return
      void video.play().catch(() => {
        if (alive && video.paused) setMode('paused')
      })
    }
    function startClip() {
      video.playbackRate = revealed ? 0.5 : 1
      video.addEventListener('seeked', play, { once: true })
      video.currentTime = start + 0.001
    }
    video.onplaying = () => {
      cancelAnimationFrame(tick)
      setMode('playing')
      tick = requestAnimationFrame(sample)
    }
    video.onpause = () => cancelAnimationFrame(tick)
    function hide() {
      if (document.hidden && !video.paused) {
        video.pause()
        setMode('paused')
      }
    }
    document.addEventListener('visibilitychange', hide)
    if (video.readyState >= 1) startClip()
    else video.onloadedmetadata = startClip
    return () => {
      alive = false
      document.removeEventListener('visibilitychange', hide)
      cancelAnimationFrame(tick)
      video.onplaying = video.onpause = video.onloadedmetadata = null
      video.removeEventListener('seeked', play)
      video.pause()
    }
  }, [start, end, revealed, replay, tell])
  function toggle() {
    const v = ref.current!
    if (mode === 'ended') restart((n) => n + 1)
    else if (v.paused) void v.play().catch(() => setMode('paused'))
    else {
      v.pause()
      setMode('paused')
    }
  }
  const progress = (t: number) => 100 * Math.max(0, Math.min(1, (t - start) / (end - start))) + '%'
  return (
    <div className="quiz-clip">
      <div
        className="quiz-lens"
        style={{
          transform:
            crop && !wide ? `translate(${crop.x * 100}%,${crop.y * 100}%) scale(${crop.scale})` : undefined,
        }}
      >
        <video
          ref={ref}
          muted
          playsInline
          preload="auto"
          src={urlFor(data.report.id, 'video.mp4')}
          onClick={toggle}
          aria-label={revealed ? 'Slow motion replay' : 'Watch the clip'}
          onError={() => setMode('error')}
          style={{ visibility: mode === 'loading' ? 'hidden' : 'visible' }}
        />
        {revealed && mode !== 'loading' && time >= tell.start - 0.15 && time <= tell.end + 0.18 && (
          <Target
            data={data}
            current={atTime(data.signals.frames, time)}
            answer={round.answer}
            scale={crop && !wide ? crop.scale : 1}
          />
        )}
      </div>
      {mode === 'error' ? (
        <p role="alert">Couldn’t play this clip.</p>
      ) : mode === 'loading' ? (
        <p role="status">Loading clip…</p>
      ) : (
        <>
          {revealed && (
            <>
              <span className="slow-motion">{mode === 'ended' ? 'Freeze frame' : '½ speed'}</span>
              {crop && (
                <button className="clip-zoom" onClick={() => setWide(!wide)}>
                  {wide ? 'Close-up' : 'Full shot'}
                </button>
              )}
            </>
          )}
          <div className="clip-controls">
            <button
              aria-label={
                mode === 'playing' ? 'Pause clip' : mode === 'ended' ? 'Replay clip' : 'Play clip'
              }
              onClick={toggle}
            >
              {mode === 'playing' ? (
                <Pause size={16} fill="currentColor" />
              ) : mode === 'ended' ? (
                <RotateCcw size={17} />
              ) : (
                <Play size={16} fill="currentColor" />
              )}
            </button>
            <div className="clip-line" aria-hidden="true">
              <i style={{ width: progress(time) }} />
              {revealed && (
                <b style={{ left: progress(tell.start), width: progress(tell.end - tell.start + start) }} />
              )}
              <span style={{ left: progress(time) }} />
            </div>
            <button onClick={() => restart((n) => n + 1)} aria-label="Restart clip">
              Replay
            </button>
          </div>
        </>
      )}
    </div>
  )
}

function Score({
  rounds,
  guesses,
  previous,
  challenge,
  again,
  review,
}: {
  rounds: Round[]
  guesses: Move[]
  previous: Move[] | null
  challenge: () => void
  again: () => void
  review: Props['review']
}) {
  const { points, longest } = tally(rounds, guesses)
  const first = previous ? tally(rounds, previous).points : null
  const result =
    first === null
      ? points === rounds.length
        ? 'Clean sweep'
        : points
          ? 'Final score'
          : 'Better luck next time'
      : first === points
        ? 'It’s a draw'
        : first > points
          ? 'Player 1 wins'
          : 'Player 2 wins'
  function mark(correct: boolean) {
    return correct ? (
      <CircleCheck size={18} className="mint" aria-label="Correct" />
    ) : (
      <CircleX size={18} className="missed" aria-label="Missed" />
    )
  }
  return (
    <div className="quiz-score">
      <div className="score-heading">
        <div className="score-dial">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            {(previous ? [previous, guesses] : [guesses]).map((player, row) =>
              rounds.map((round, i) => {
                const step = 100 / rounds.length
                return (
                  <circle
                    key={row + '-' + i}
                    cx="60"
                    cy="60"
                    r={54 - row * 10}
                    stroke={player[i] === round.answer ? 'var(--accent)' : '#ff9284'}
                    strokeWidth="7"
                    fill="none"
                    pathLength="100"
                    transform="rotate(-90 60 60)"
                    strokeDasharray={step - 1 + ' ' + (101 - step)}
                    strokeDashoffset={-i * step}
                  />
                )
              }),
            )}
          </svg>
          <strong>
            {first ?? points}
            <span>{previous ? '–' : '/'}</span>
            {previous ? points : rounds.length}
          </strong>
        </div>
        <div>
          <h3>{result}</h3>
          <p>{previous ? 'Player 1 vs Player 2' : 'Best streak · ' + longest}</p>
        </div>
      </div>
      {previous && (
        <div className="score-players">
          <span>P1</span>
          <span>P2</span>
        </div>
      )}
      {rounds.map((round, i) => (
        <button
          key={i}
          className="score-row"
          onClick={() => review(round.tell)}
          aria-label={'Review ' + round.tell.title + ' at ' + timecode(round.tell.at, true)}
        >
          {previous && mark(previous[i] === round.answer)}
          {mark(guesses[i] === round.answer)}
          <span>{round.tell.title}</span>
          <small className="number">{timecode(round.tell.at, true)}</small>
          <Play size={14} />
        </button>
      ))}
      <div className="quiz-actions">
        {!previous && (
          <button onClick={challenge}>
            <Users size={17} />
            Challenge a friend
          </button>
        )}
        <button className="analyse" onClick={again}>
          <RotateCcw size={16} />
          New game
        </button>
      </div>
    </div>
  )
}

export function SpotTheTell({ data, tells, runs, close, review }: Props) {
  const clips = useMemo(() => gameClips(tells, data.signals.frames, runs), [data, tells, runs])
  const [rounds, setRounds] = useState(() => deal(clips))
  const [index, setIndex] = useState(0)
  const [guesses, setGuesses] = useState<Move[]>([])
  const [previous, setPrevious] = useState<Move[] | null>(null)
  const [handoff, setHandoff] = useState(false)
  const round = rounds[index]
  const choice: Move | undefined = guesses[index]
  const { streak, points } = tally(rounds, guesses)
  const won = round && choice === round.answer
  function guess(move: Move) {
    if (!choice) setGuesses([...guesses, move])
  }
  useEffect(() => {
    if (choice || !round || handoff) return
    const pick = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || !['1', '2', '3'].includes(e.key)) return
      setGuesses((g) => (g.length === index ? [...g, round.choices[Number(e.key) - 1]] : g))
    }
    window.addEventListener('keydown', pick)
    return () => window.removeEventListener('keydown', pick)
  }, [round, index, choice, handoff])
  function reset(versus: boolean) {
    if (!versus) setRounds(deal(clips))
    setPrevious(versus ? guesses : null)
    setHandoff(versus)
    setGuesses([])
    setIndex(0)
  }
  return (
    <Dialog title="Spot the tell" className="quiz" close={close}>
      {!rounds.length ? (
        <p>No clear clips in this selection. Try the sample in History.</p>
      ) : handoff ? (
        <div className="handoff">
          <Users size={46} className="mint" />
          <h3>Player 2</h3>
          <p>Pass the screen over. Same clips, same choices.</p>
          <button className="analyse" onClick={() => setHandoff(false)}>
            <Play size={16} fill="currentColor" />
            Start turn
          </button>
        </div>
      ) : !round ? (
        <Score
          {...{ rounds, guesses, previous, review }}
          challenge={() => reset(true)}
          again={() => reset(false)}
        />
      ) : (
        <>
          <div className="round-line">
            <strong>
              {previous ? 'Player 2 · ' : ''}Round {index + 1} of {rounds.length}
            </strong>
            <div className="round-marks" aria-hidden="true">
              {rounds.map((r, i) => (
                <i
                  key={i}
                  className={
                    guesses[i] ? (guesses[i] === r.answer ? 'hit' : 'miss') : i === index ? 'current' : ''
                  }
                />
              ))}
            </div>
            <span>
              <Flame size={16} />
              Streak {streak}
            </span>
            <span>{points} correct</span>
          </div>
          <ClipPlayer key={index} data={data} round={round} revealed={!!choice} />
          {choice ? (
            <div className="answer" aria-live="polite">
              <div>
                <h3>
                  {won ? (
                    <>
                      <CircleCheck className="mint" size={20} />
                      Got it
                    </>
                  ) : (
                    <>
                      <CircleX className="missed" size={20} />
                      Your pick · {moves[choice]}
                    </>
                  )}
                </h3>
                <strong>{round.tell.title}</strong>
                <p>{round.tell.detail}</p>
              </div>
              <button autoFocus className="analyse" onClick={() => setIndex(index + 1)}>
                {index === rounds.length - 1 ? 'See score' : 'Next clip'}
                <ArrowRight size={16} />
              </button>
            </div>
          ) : (
            <div className="question">
              <h3>Which tell did the scanner flag?</h3>
              <div className="choices">
                {round.choices.map((move, i) => {
                  const Icon = icons[move]
                  return (
                    <button key={move} onClick={() => guess(move)} aria-keyshortcuts={String(i + 1)}>
                      <Icon size={18} />
                      {moves[move]}
                      <small aria-hidden="true">{i + 1}</small>
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </>
      )}
    </Dialog>
  )
}
