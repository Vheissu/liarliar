import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Activity,
  AlertCircle,
  CircleHelp,
  Clipboard,
  FileVideo,
  Gamepad2,
  History as HistoryIcon,
  Upload,
  Video,
  X,
} from 'lucide-react'
import { fetchData, loadAnalysis, type Analysis, type Asked, type HistoryData, type Job } from './model'
import { Dialog } from './Dialogs'
import { Guide } from './Guide'
import { History } from './History'
import { HotSeat } from './HotSeat'
import { Player } from './Player'
import { parseTimes } from './behaviour'
import { addressFor, forget, requestedJob } from './place'
import { Progress } from './Progress'
import './style.css'

type Sheet = 'History' | 'How it works'
const headers = { 'X-Liar-Liar': '1' }
function YouTube() {
  return (
    <svg width="25" height="19" viewBox="0 0 28 20" fill="none" aria-hidden>
      <path
        d="M27.4 3.1A3.6 3.6 0 0 0 25 .65C22.7 0 14 0 14 0S5.3 0 3 .65A3.6 3.6 0 0 0 .6 3C0 5.3 0 10 0 10s0 4.7.6 7A3.6 3.6 0 0 0 3 19.35C5.3 20 14 20 14 20s8.7 0 11-.65a3.6 3.6 0 0 0 2.4-2.4C28 14.7 28 10 28 10s0-4.7-.6-6.9Z"
        fill="#FF323C"
      />
      <path fill="#fff" d="M11.2 5.6 18.6 10l-7.4 4.4z" />
    </svg>
  )
}

function App() {
  const [url, setURL] = useState('')
  const [examples, setExamples] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [history, setHistory] = useState<HistoryData | null>(null)
  const [id, setId] = useState('')
  const [analysis, setAnalysis] = useState<Analysis | null>(null)
  const [version, reload] = useState(0)
  const [error, setError] = useState('')
  const [game, setGame] = useState(false)
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [seat, setSeat] = useState(false)
  const [busy, setBusy] = useState(false)
  const [tracking, setTracking] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const job = history?.jobs.find((j) => j.id === tracking)
  const refresh = useCallback(async () => {
    const h = await fetchData<HistoryData>('/api/history')
    setHistory(h)
    return h
  }, [])

  const open = useCallback((key: string, replace = false) => {
    const address = addressFor(location.href, key)
    if (address !== location.href) window.history[replace ? 'replaceState' : 'pushState'](null, '', address)
    setId(key)
  }, [])

  useEffect(() => {
    refresh()
      .then((h) => {
        const ongoing = h.jobs.find((j) => j.state === 'working')
        if (ongoing) setTracking(ongoing.id)
        open(requestedJob(location.search, h.jobs) ?? 'sample', true)
      })
      .catch(() => setError('The local analysis server is unavailable.'))
    const back = () => {
      const key = new URLSearchParams(location.search).get('a')
      if (key) setId(key)
    }
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [refresh, open])

  useEffect(() => {
    if (!id) return
    const controller = new AbortController()
    loadAnalysis(id, controller.signal)
      .then(setAnalysis)
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message)
      })
    return () => controller.abort()
  }, [id, version])

  useEffect(() => {
    if (analysis) document.title = analysis.report.title + ' · Liar Liar'
  }, [analysis])

  useEffect(() => {
    if (!tracking) return
    let stopped = false,
      timer: number
    async function poll() {
      try {
        const h = await refresh()
        if (stopped) return
        const item = h.jobs.find((j) => j.id === tracking)
        if (item?.state === 'working') {
          timer = window.setTimeout(poll, 1500)
          return
        }
        if (item?.state === 'ready') {
          open(item.id)
          setError('')
          setURL('')
          setExamples('')
          setFile(null)
        }
        if (item?.state === 'error') setError(item.stage)
        setTracking('')
      } catch {
        if (!stopped) timer = window.setTimeout(poll, 3500)
      }
    }
    void poll()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [tracking, refresh, open])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy || tracking) return
    if (!url.trim() && !file) {
      input.current?.focus()
      setError('Paste a YouTube link or upload a video.')
      return
    }
    const body = new FormData()
    if (file) body.set('video', file)
    else body.set('url', url.trim())
    try {
      if (examples.trim()) for (const t of parseTimes(examples)) body.append('timestamps', String(t))
    } catch (e) {
      setError((e as Error).message)
      return
    }
    await start(body)
  }

  async function start(body: FormData) {
    setError('')
    setBusy(true)
    try {
      const created = await fetchData<Job>('/api/analyses', { method: 'POST', headers, body })
      setTracking(created.id)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  function testSubject(video: File, title: string, questions: Asked[]) {
    const body = new FormData()
    body.set('video', video)
    body.set('title', title)
    body.set('questions', JSON.stringify(questions))
    setSeat(false)
    void start(body)
  }

  async function remove(key: string) {
    try {
      await fetchData('/api/analyses/' + key, { method: 'DELETE', headers })
      forget(key)
      if (key === tracking) setTracking('')
      const h = await refresh()
      if (id === key) open(h.jobs.find((item) => item.state === 'ready')?.id || 'sample', true)
    } catch (e) {
      setSheet(null)
      setError((e as Error).message)
    }
  }

  async function rename(key: string, title: string) {
    try {
      await fetchData('/api/analyses/' + key, {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ title }),
      })
      await refresh()
      if (id === key) reload((n) => n + 1)
    } catch (e) {
      setSheet(null)
      setError((e as Error).message)
    }
  }

  async function paste() {
    try {
      const text = await navigator.clipboard.readText()
      if (text) {
        setURL(text.trim())
        setError('')
      } else setError('The clipboard is empty.')
    } catch {
      setError('Use your keyboard to paste the link.')
    }
    input.current?.focus()
  }
  const running = !!tracking || busy
  const ready = !!url.trim() || !!file
  return (
    <>
      <header>
        <div className="wrap bar">
          <a className="brand" href="/" aria-label="Liar Liar">
            <img src="/flame.svg" alt="" />
            <span>Liar Liar</span>
          </a>
          <form className="ingest" onSubmit={submit}>
            <div className="input-line">
              {file ? <FileVideo size={20} /> : <YouTube />}
              <input
                ref={input}
                value={file?.name || url}
                readOnly={!!file}
                onChange={(e) => {
                  if (!e.target.value.trim()) setExamples('')
                  setURL(e.target.value)
                  setError('')
                }}
                aria-label="YouTube link"
                spellCheck={false}
                placeholder="YouTube link"
                disabled={running}
              />
              {ready ? (
                <button
                  type="button"
                  aria-label="Clear video"
                  title="Clear"
                  disabled={running}
                  onClick={() => {
                    setFile(null)
                    setExamples('')
                    setURL('')
                    setError('')
                  }}
                >
                  <X size={18} />
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="paste"
                    aria-label="Paste link"
                    title="Paste a link"
                    disabled={running}
                    onClick={paste}
                  >
                    <Clipboard size={16} />
                  </button>
                  <button
                    type="button"
                    className="upload"
                    aria-label="Upload video"
                    title="Upload a video"
                    disabled={running}
                    onClick={() => picker.current?.click()}
                  >
                    <Upload size={16} />
                    <span>Upload</span>
                  </button>
                  <button
                    type="button"
                    className="upload"
                    aria-label="Hot seat"
                    title="Record someone answering questions"
                    disabled={running}
                    onClick={() => setSeat(true)}
                  >
                    <Video size={17} />
                    <span>Hot seat</span>
                  </button>
                </>
              )}
              <input
                ref={picker}
                type="file"
                accept="video/*,.mkv"
                hidden
                onChange={(e) => {
                  const video = e.target.files?.[0]
                  if (video) {
                    setFile(video)
                    setURL('')
                    setError('')
                  }
                  e.target.value = ''
                }}
              />
            </div>
            <button className="analyse" type="submit" disabled={running}>
              {running ? 'Analysing…' : 'Analyse'}
            </button>
            {ready && !running && (
              <label className="reference-input">
                <span>
                  Follow one person <small>optional</small>
                </span>
                <input
                  type="text"
                  placeholder="01:55, 23:05"
                  value={examples}
                  onChange={(e) => setExamples(e.target.value)}
                />
                <small>Times when their face is clear. You can add these later.</small>
              </label>
            )}
          </form>
          <nav>
            {analysis && (
              <button
                className="play-quiz"
                aria-label="Spot the tell"
                title="Spot the tell"
                disabled={running}
                onClick={() => setGame(true)}
              >
                <Gamepad2 size={19} />
                <span>Spot the tell</span>
              </button>
            )}
            <button aria-label="History" title="History" onClick={() => setSheet('History')}>
              <HistoryIcon size={18} />
              <span>History</span>
            </button>
            <button aria-label="How it works" title="How it works" onClick={() => setSheet('How it works')}>
              <CircleHelp size={18} />
              <span>Guide</span>
            </button>
            {history && (
              <span
                className="model"
                title={
                  history.hasKey
                    ? 'GPT-6.3 Astra is ready'
                    : 'Set OPENAI_API_KEY and restart the server to add transcripts and Astra'
                }
              >
                <i className={history.hasKey ? 'online' : ''} />
                {history.hasKey ? 'Astra' : 'Local only'}
              </span>
            )}
          </nav>
        </div>
      </header>
      <div className="wrap">
        {error && (
          <div className="warning" role="alert">
            <AlertCircle size={17} />
            {error}
            <button aria-label="Dismiss" onClick={() => setError('')}>
              <X size={16} />
            </button>
          </div>
        )}
        {running && (
          <Progress job={job} uploading={!!file} cancel={job ? () => void remove(job.id) : undefined} />
        )}
        {analysis ? (
          <Player
            key={analysis.report.id}
            data={analysis}
            game={game}
            closeGame={() => setGame(false)}
            hasKey={!!history?.hasKey}
            reload={() => reload((n) => n + 1)}
          />
        ) : (
          !error && (
            <div role="status" className="loading">
              <Activity size={32} />
              Loading analysis
            </div>
          )
        )}
      </div>
      {seat && <HotSeat hasKey={!!history?.hasKey} close={() => setSeat(false)} analyse={testSubject} />}
      {sheet && (
        <Dialog title={sheet} className="roomy" close={() => setSheet(null)}>
          {sheet === 'History' ? (
            <History
              jobs={history?.jobs || []}
              active={id}
              rename={rename}
              remove={remove}
              open={(key) => {
                open(key)
                setSheet(null)
                setError('')
              }}
            />
          ) : (
            <Guide />
          )}
        </Dialog>
      )}
    </>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
