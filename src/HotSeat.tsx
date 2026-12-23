import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, Mic, Plus, RotateCcw, ScanLine, Trash2, Video } from 'lucide-react'
import { Dialog } from './Dialogs'
import { timecode, type Asked } from './model'
import { decks, maxPrompts, record, savedGuesses, warmUp, type Prompt } from './seat'
import './hotseat.css'

const storage = 'liarliar.deck'
const deckOf = (index: number): Prompt[] => [
  ...warmUp.map((text) => ({ text, control: true })),
  ...decks[index].prompts.map((text) => ({ text, control: false })),
]
function savedDeck(): Prompt[] {
  try {
    const saved = JSON.parse(localStorage.getItem(storage) ?? '')
    if (Array.isArray(saved) && saved.length && saved.every((p) => typeof p.text === 'string'))
      return saved.map((p) => ({ text: p.text, control: !!p.control }))
  } catch {
    /* First visit, or storage is blocked. */
  }
  return deckOf(0)
}

function cameraError(e: unknown) {
  const name = e instanceof DOMException ? e.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return 'The browser blocked the camera. Allow it for this page, then try again.'
  if (name === 'NotFoundError' || name === 'OverconstrainedError')
    return 'No camera and microphone found. Connect them and try again.'
  if (name === 'NotReadableError') return 'Another app is using the camera. Close it and try again.'
  return 'Couldn’t start the camera. Try again, or upload a recording.'
}

const formats = [
  'video/mp4;codecs=avc1.640028,mp4a.40.2',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
  'video/mp4',
]

function Level({ stream }: { stream: MediaStream }) {
  const bar = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!stream.getAudioTracks().length) return
    const audio = new AudioContext()
    const meter = audio.createAnalyser()
    meter.fftSize = 512
    audio.createMediaStreamSource(stream).connect(meter)
    const samples = new Float32Array(meter.fftSize)
    let id = 0
    const tick = () => {
      meter.getFloatTimeDomainData(samples)
      const loud = Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length)
      if (bar.current) bar.current.style.width = Math.min(100, loud * 420) + '%'
      id = requestAnimationFrame(tick)
    }
    tick()
    return () => {
      cancelAnimationFrame(id)
      void audio.close()
    }
  }, [stream])
  return (
    <div className="seat-level" aria-hidden="true">
      <Mic size={14} />
      <span>
        <i ref={bar} />
      </span>
    </div>
  )
}

function PromptList({
  title,
  note,
  prompts,
  control,
  change,
}: {
  title: string
  note: string
  prompts: Prompt[]
  control: boolean
  change: (next: Prompt[]) => void
}) {
  const mine = prompts.map((p, i) => ({ ...p, i })).filter((p) => p.control === control)
  return (
    <fieldset>
      <legend>{title}</legend>
      <p>{note}</p>
      {mine.map(({ text, i }, n) => (
        <div key={i} className="seat-prompt">
          <span className="number">{n + 1}</span>
          <input
            value={text}
            maxLength={200}
            aria-label={title + ' ' + (n + 1)}
            onChange={(e) => change(prompts.map((p, k) => (k === i ? { ...p, text: e.target.value } : p)))}
          />
          <button
            type="button"
            aria-label={'Remove ' + title.toLowerCase() + ' ' + (n + 1)}
            disabled={!control && mine.length < 2}
            onClick={() => change(prompts.filter((_, k) => k !== i))}
          >
            <Trash2 size={15} />
          </button>
        </div>
      ))}
      <button
        type="button"
        className="seat-add"
        disabled={prompts.length >= maxPrompts}
        onClick={() => {
          const at = control ? prompts.filter((p) => p.control).length : prompts.length
          change([...prompts.slice(0, at), { text: '', control }, ...prompts.slice(at)])
        }}
      >
        <Plus size={15} />
        Add a question
      </button>
    </fieldset>
  )
}

export function HotSeat({
  hasKey,
  close,
  analyse,
}: {
  hasKey: boolean
  close: () => void
  analyse: (video: File, title: string, questions: Asked[]) => void
}) {
  const [prompts, setPrompts] = useState(savedDeck)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [error, setError] = useState('')
  const [step, setStep] = useState<'setup' | 'countdown' | 'recording' | 'review'>('setup')
  const [count, setCount] = useState(3)
  const [asked, setAsked] = useState<Asked[]>([])
  const [elapsed, setElapsed] = useState(0)
  const [clip, setClip] = useState<{ file: File; url: string } | null>(null)
  const [name, setName] = useState('')
  const [leaving, setLeaving] = useState(false)
  const camera = useRef<HTMLVideoElement>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const began = useRef(0)
  const deck = prompts.filter((p) => p.text.trim())
  const live = step === 'recording'
  const current = asked.length ? deck[asked.length - 1] : undefined

  const open = useRef(true)
  const connect = useCallback(async () => {
    setError('')
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
        throw new Error('Unsupported browser')
      const next = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30 },
          facingMode: 'user',
        },
        audio: true,
      })
      // Someone can close the dialog, then allow the camera. Turn it off again.
      if (open.current) setStream(next)
      else next.getTracks().forEach((t) => t.stop())
    } catch (e) {
      setError(cameraError(e))
    }
  }, [])
  useEffect(() => {
    open.current = true
    void connect()
    return () => {
      open.current = false
    }
  }, [connect])
  useEffect(() => {
    if (camera.current && stream) camera.current.srcObject = stream
  }, [stream, step])
  // Always let go of the camera, after a take or when the dialog closes.
  useEffect(() => () => stream?.getTracks().forEach((t) => t.stop()), [stream])
  useEffect(() => {
    return () => {
      if (clip) URL.revokeObjectURL(clip.url)
    }
  }, [clip])

  function change(next: Prompt[]) {
    setPrompts(next)
    try {
      localStorage.setItem(storage, JSON.stringify(next))
    } catch {
      /* The deck still works for this session. */
    }
  }

  useEffect(() => {
    if (step !== 'countdown') return
    if (count > 0) {
      const timer = setTimeout(() => setCount(count - 1), 800)
      return () => clearTimeout(timer)
    }
    const type = formats.find((f) => MediaRecorder.isTypeSupported(f))
    const chunks: Blob[] = []
    const take = new MediaRecorder(stream!, {
      ...(type ? { mimeType: type } : {}),
      videoBitsPerSecond: 6_000_000,
      audioBitsPerSecond: 128_000,
      // Jumping between tells needs a key frame close by.
      videoKeyFrameIntervalDuration: 1000,
    } as MediaRecorderOptions)
    recorder.current = take
    take.onstart = () => {
      began.current = performance.now()
      setAsked([{ start: 0.2, ...deck[0] }])
      setElapsed(0)
      setStep('recording')
    }
    take.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data)
    }
    take.onerror = () => {
      setError('The recording stopped early. Try again.')
      setStep('setup')
    }
    take.onstop = () => {
      const file = new File(chunks, 'hot-seat.' + (take.mimeType.includes('mp4') ? 'mp4' : 'webm'), {
        type: take.mimeType,
      })
      setClip({ file, url: URL.createObjectURL(file) })
      setStream(null)
      setStep('review')
    }
    take.start(1000)
    // The deck and camera can’t change once the countdown starts.
  }, [step, count])

  const next = useCallback(() => {
    if (recorder.current?.state !== 'recording') return
    const start = (performance.now() - began.current) / 1000
    // Ignore a double press. Nobody answers in under a second.
    if (asked.length && start - asked[asked.length - 1].start < 1) return
    if (asked.length >= deck.length) recorder.current.stop()
    else setAsked([...asked, { start: Number(start.toFixed(2)), ...deck[asked.length] }])
  }, [asked, deck])

  useEffect(() => {
    if (!live) return
    const timer = setInterval(() => setElapsed((performance.now() - began.current) / 1000), 200)
    const key = (e: KeyboardEvent) => {
      if ((e.key !== ' ' && e.key !== 'ArrowRight') || e.repeat) return
      e.preventDefault()
      next()
    }
    window.addEventListener('keydown', key)
    return () => {
      clearInterval(timer)
      window.removeEventListener('keydown', key)
    }
  }, [live, next])

  // Closing mid-take keeps what was recorded. Closing after that asks first.
  function leave() {
    if (live) recorder.current?.stop()
    else if (step === 'review' && !leaving) setLeaving(true)
    else close()
  }

  function again() {
    setLeaving(false)
    setClip(null)
    setAsked([])
    setStep('setup')
    void connect()
  }

  const [score] = useState(() => record(savedGuesses()))
  const last = asked.length >= deck.length
  const nth = (p: Prompt) => deck.filter((q) => q.control === p.control).indexOf(p) + 1
  return (
    <Dialog title="Hot seat" className="seat" close={leave} closed={close}>
      {step === 'review' && clip ? (
        <div className="seat-review">
          <video
            controls
            playsInline
            src={clip.url}
            aria-label="Your recording"
            onLoadedMetadata={(e) => {
              // Recordings carry no length. Seeking past the end finds it.
              const v = e.currentTarget
              if (v.duration !== Infinity) return
              v.addEventListener('durationchange', () => (v.currentTime = 0), { once: true })
              v.currentTime = 1e7
            }}
          />
          <div>
            <h3>
              {asked.length} questions in {timecode(elapsed)}
            </h3>
            <ol>
              {asked.map((q) => (
                <li key={q.start}>
                  <span className="number">{timecode(q.start)}</span>
                  {q.text}
                </li>
              ))}
            </ol>
            <label>
              Who’s in the seat?
              <input
                value={name}
                maxLength={60}
                placeholder="Sam"
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            {leaving && (
              <p role="alert" className="seat-discard">
                Discard this recording?
                <button onClick={() => setLeaving(false)}>Keep it</button>
                <button onClick={close}>Discard</button>
              </p>
            )}
            <div className="seat-actions">
              <button onClick={again}>
                <RotateCcw size={16} />
                Record again
              </button>
              <button
                className="analyse"
                onClick={() =>
                  analyse(clip.file, name.trim() ? 'Hot seat with ' + name.trim() : 'Hot seat', asked)
                }
              >
                <ScanLine size={17} />
                Analyse
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className={'seat-stage ' + step}>
          <div className="seat-side">
            <div className="seat-camera">
              {stream && <video ref={camera} autoPlay muted playsInline aria-label="Camera" />}
              {stream && step === 'setup' && (
                <svg viewBox="0 0 160 90" aria-hidden="true">
                  <ellipse cx="80" cy="35" rx="14" ry="18.5" />
                  <path d="M36 90c1-17 12-26 31-30m57 30c-1-17-12-26-31-30" />
                </svg>
              )}
              {!stream && !error && <p role="status">Starting the camera…</p>}
              {error && (
                <p role="alert">
                  {error}
                  <button onClick={() => void connect()}>Try again</button>
                </p>
              )}
              {stream && step === 'setup' && <Level stream={stream} />}
              {step === 'countdown' && <strong className="seat-count">{count || 'Go'}</strong>}
              {live && (
                <span className="seat-clock number">
                  <i />
                  {timecode(elapsed)}
                </span>
              )}
            </div>
            {step === 'setup' && (
              <p>
                Line up with the outline and face a window or a lamp. Keep one person in the shot, with
                their shoulders and hands showing.
              </p>
            )}
            {step === 'setup' && score.played > 0 && (
              <p>
                Liar Liar has picked a real lie in {score.right} of {score.played}{' '}
                {score.played === 1 ? 'round' : 'rounds'}. Picking at random would average{' '}
                {score.chance.toFixed(1)}.
              </p>
            )}
          </div>
          {live && current ? (
            <div className="seat-question" aria-live="polite">
              <span>
                {current.control ? 'Warm-up' : 'Question'} {nth(current)} of{' '}
                {deck.filter((p) => p.control === current.control).length}
              </span>
              <h3>{current.text}</h3>
              <div className="seat-marks" aria-hidden="true">
                {deck.map((p, i) => (
                  <i key={i} className={(i < asked.length ? 'done' : '') + (p.control ? ' warm' : '')} />
                ))}
              </div>
              <button className="analyse" onClick={next}>
                {last ? <Check size={17} /> : <ArrowRight size={17} />}
                {last ? 'Finish' : 'Next question'}
              </button>
            </div>
          ) : (
            step === 'setup' && (
              <div className="seat-deck">
                <p>
                  Sit someone down, press record and work through the cards. Let them read each one before
                  they answer.{' '}
                  {hasKey
                    ? 'The video stays on this computer. The sound and a few still frames go to OpenAI for the transcript and notes.'
                    : 'Everything stays on this computer.'}
                </p>
                <div className="seat-decks" role="group" aria-label="Question decks">
                  {decks.map((d, i) => {
                    const chosen = d.prompts.every((text) => prompts.some((p) => p.text === text))
                    return (
                      <button
                        key={d.name}
                        aria-pressed={chosen}
                        onClick={() => change(deckOf(i))}
                        title={d.note}
                      >
                        {d.name}
                      </button>
                    )
                  })}
                </div>
                <PromptList
                  title="Warm-up"
                  note="Easy ones with honest answers. They set the baseline."
                  control
                  {...{ prompts, change }}
                />
                <PromptList
                  title="For real"
                  note="The answers you want to test."
                  control={false}
                  {...{ prompts, change }}
                />
                <button
                  className="analyse seat-record"
                  disabled={!stream || !deck.some((p) => !p.control)}
                  onClick={() => {
                    setCount(3)
                    setStep('countdown')
                  }}
                >
                  <Video size={18} />
                  Start recording
                </button>
              </div>
            )
          )}
        </div>
      )}
    </Dialog>
  )
}
