import { useState } from 'react'
import { ScanEye } from 'lucide-react'
import { tellKey } from './dismissed'
import { lookAt, onFace, sentence, verdicts } from './looks'
import { fetchData, urlFor, type Look } from './model'
import type { Tell } from './tells'
import './look.css'

const tones = { Clear: 'clear', Partly: 'partly', 'Not visible': 'missing' }

// Detectors work from landmarks. Astra looks at the frames themselves and says
// whether the movement is there, along with an everyday reason for it.
export function SecondLook({
  id,
  tells,
  looks,
  add,
}: {
  id: string
  tells: Tell[]
  looks: Look[]
  add: (more: Look[]) => void
}) {
  const [busy, setBusy] = useState('')
  const [failed, setFailed] = useState<{ key: string; message: string } | null>(null)
  // A still can’t show a pause, a pitch or a phrase.
  const pending = tells
    .filter((t) => t.group !== 'Voice' && t.group !== 'Words' && !lookAt(looks, t))
    .slice(0, 8)
  const key = pending.map(tellKey).join()
  if (!key) return null
  async function ask() {
    setBusy(key)
    setFailed(null)
    try {
      const found = await fetchData<{ looks: Look[] }>(urlFor(id, 'look'), {
        method: 'POST',
        headers: { 'X-Liar-Liar': '1', 'Content-Type': 'application/json' },
        body: JSON.stringify(
          pending.map((t) => {
            const { title, detail, start, at, end } = t
            return { title, detail, start, at, end, face: onFace(t) }
          }),
        ),
      })
      add(found.looks)
    } catch (e) {
      setFailed({ key, message: (e as Error).message })
    } finally {
      setBusy('')
    }
  }
  return (
    <section className="look" aria-label="Second look">
      {busy === key ? (
        <>
          <p role="status">
            <ScanEye size={16} />
            Looking at the frames…
          </p>
          <progress aria-label="Looking at the frames" />
        </>
      ) : (
        <button disabled={!!busy} onClick={() => void ask()}>
          <ScanEye size={16} />
          Get a second look
        </button>
      )}
      <small>Sends up to 12 frames to OpenAI. Astra checks the movement is really there.</small>
      {failed?.key === key && <p role="alert">{failed.message}</p>}
    </section>
  )
}

// The answer sits under the tell it’s about.
export function LookNote({ look, dismiss }: { look: Look; dismiss: () => void }) {
  const missing = look.visible === 'Not visible'
  return (
    <div className={'look-note ' + tones[look.visible]} role="note" aria-label="Second look">
      <ScanEye size={16} />
      <p>
        <strong>{verdicts[look.visible]}.</strong> {sentence(look.seen)}
      </p>
      <p>
        {missing ? 'What set it off' : 'Everyday reason'}: {sentence(look.ordinary)}
      </p>
      {missing && <button onClick={dismiss}>Dismiss this tell</button>}
    </div>
  )
}
