import { useEffect, useEffectEvent, useState } from 'react'
import { AudioLines } from 'lucide-react'
import { fetchData, urlFor } from './model'

type Progress = { busy: boolean; progress: number; error: string }

const ask = (url: string, options?: RequestInit) =>
  fetchData<Progress>(url, options).catch((e: Error): Progress => ({
    busy: false,
    progress: 0,
    error: e.message,
  }))

// An analysis made without a key, or after a failed request, can gain its
// transcript later. Tracking takes the longest and never has to run again.
export function AddTranscript({
  id,
  hasKey,
  done,
  children,
}: {
  id: string
  hasKey: boolean
  done: () => void
  children: string
}) {
  // Null until the server says whether one is already on its way.
  const [state, setState] = useState<Progress | null>(null)
  const url = urlFor(id, 'transcript')
  const settle = useEffectEvent((next: Progress) => {
    if (state?.busy && !next.busy && !next.error) done()
    else setState(next)
  })
  const waiting = hasKey && (!state || state.busy)
  useEffect(() => {
    if (!waiting) return
    let live = true
    const timer = setTimeout(
      async () => {
        const next = await ask(url)
        if (live) settle(next)
      },
      state ? 1500 : 0,
    )
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [url, waiting, state])
  const busy = !!state?.busy
  const part = state?.progress ?? 0
  return (
    <div className="add-transcript">
      <p>
        {children}{' '}
        {hasKey
          ? 'Adding one keeps the tracking you already have.'
          : 'Set OPENAI_API_KEY, restart the server and add one here.'}
      </p>
      {hasKey && (
        <button
          className="make-short"
          disabled={busy}
          onClick={async () => {
            setState({ busy: true, progress: 0, error: '' })
            setState(await ask(url, { method: 'POST', headers: { 'X-Liar-Liar': '1' } }))
          }}
        >
          <AudioLines size={17} />
          {busy ? 'Transcribing' + (part ? ' ' + Math.round(part * 100) + '%' : '…') : 'Add transcript'}
        </button>
      )}
      {busy && <progress aria-label="Transcribing" value={part || undefined} />}
      {state?.error && <p role="alert">{state.error}</p>}
    </div>
  )
}
