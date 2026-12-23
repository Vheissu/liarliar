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
  ScanLine,
  Upload,
  X,
} from 'lucide-react'
import { fetchData, loadAnalysis, type Analysis, type HistoryData, type Job } from './model'
import { Dialog, Guide, History } from './Dialogs'
import { Player } from './Player'
import { parseTimes } from './behaviour'
import { addressFor, forget, requestedJob } from './place'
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
    setError('')
    setBusy(true)
    try {
      if (examples.trim()) for (const t of parseTimes(examples)) body.append('timestamps', String(t))
      const created = await fetchData<Job>('/api/analyses', { method: 'POST', headers, body })
      setTracking(created.id)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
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
  return (
    <>
      <header>
        <div className="wrap bar">
          <div className="brand">
            <img src="/flame.svg" alt="" />
            Liar Liar
          </div>
          <nav>
            {history && (
              <span
                className="model"
                title={history.hasKey ? 'OpenAI API key configured' : 'Set OPENAI_API_KEY to enable Astra'}
              >
                <i className={history.hasKey ? 'online' : ''} />
                {history.hasKey ? 'GPT-6.3 Astra' : 'Local only'}
              </span>
            )}
            {analysis && (
              <button
                className="play-quiz"
                aria-label="Spot the tell"
                disabled={running}
                onClick={() => setGame(true)}
              >
                <Gamepad2 size={19} />
                Spot the tell
              </button>
            )}
            <button aria-label="History" onClick={() => setSheet('History')}>
              <HistoryIcon size={18} />
              <span>History</span>
            </button>
            <button aria-label="How it works" onClick={() => setSheet('How it works')}>
              <CircleHelp size={18} />
              <span>How it works</span>
            </button>
          </nav>
        </div>
      </header>
      <div className="wrap">
        <form className="ingest" onSubmit={submit}>
          <div className="input-line">
            {file ? <FileVideo size={22} /> : <YouTube />}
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
              placeholder="Paste a YouTube link"
              disabled={running}
            />
            {file || url ? (
              <button
                type="button"
                aria-label="Clear video"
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
              <button type="button" aria-label="Paste link" disabled={running} onClick={paste}>
                <Clipboard size={16} />
                <span>Paste</span>
              </button>
            )}
            <button
              className="upload"
              type="button"
              disabled={running}
              onClick={() => picker.current?.click()}
              aria-label="Upload video"
              title="Upload a video"
            >
              <Upload size={17} />
              <span>Upload</span>
            </button>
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
            <ScanLine size={20} />
            {running ? (
              'Analysing…'
            ) : (
              <>
                Analyse<span> video</span>
              </>
            )}
          </button>
          {(url.trim() || file) && (
            <label className="reference-input">
              <span>
                Focus timestamps <small>(optional)</small>
              </span>
              <input
                type="text"
                placeholder="01:55, 23:05"
                value={examples}
                onChange={(e) => setExamples(e.target.value)}
                disabled={running}
              />
              <small>Choose clear views of the same person.</small>
            </label>
          )}
        </form>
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
          <div className="progress" role="status">
            <Activity size={19} />
            <div>
              <strong>{job?.stage || (file ? 'Uploading video' : 'Starting analysis')}</strong>
              <progress value={job?.progress} max={100} />
            </div>
            {job && (
              <>
                <span>{Math.floor(job.progress)}%</span>
                <button onClick={() => void remove(job.id)}>Cancel</button>
              </>
            )}
          </div>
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
      {sheet && (
        <Dialog title={sheet} close={() => setSheet(null)}>
          {sheet === 'History' ? (
            <History
              jobs={history?.jobs || []}
              active={id}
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
