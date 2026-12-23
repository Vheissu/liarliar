import { useState } from 'react'
import { AudioLines } from 'lucide-react'
import { fetchData, urlFor } from './model'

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
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function add() {
    setBusy(true)
    setError('')
    try {
      await fetchData(urlFor(id, 'transcript'), { method: 'POST', headers: { 'X-Liar-Liar': '1' } })
      done()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="add-transcript">
      <p>
        {children}{' '}
        {hasKey
          ? 'Adding one keeps the tracking you already have.'
          : 'Set OPENAI_API_KEY, restart the server and add one here.'}
      </p>
      {hasKey && (
        <button className="make-short" disabled={busy} onClick={add}>
          <AudioLines size={17} />
          {busy ? 'Transcribing…' : 'Add transcript'}
        </button>
      )}
      {busy && <progress aria-label="Transcribing" />}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
