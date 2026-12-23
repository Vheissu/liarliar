import { useState } from 'react'
import { ScanEye } from 'lucide-react'
import { tellKey } from './dismissed'
import { fetchData, urlFor } from './model'
import type { Tell } from './tells'
import './look.css'

type Look = { index: number; visible: 'Clear' | 'Partly' | 'Not visible'; seen: string; ordinary: string }

// One answer per tell, so going back to a moment shows it again without asking
// and dismissing one tell keeps the rest. Null means Astra left it out.
const answers = new Map<string, Look | null>()

const sentence = (text: string) => text.trim().replace(/[.\s]*$/, '.')

// Detectors work from landmarks. Astra looks at the frames themselves and says
// whether the movement is there, along with an everyday reason for it.
export function SecondLook({
  id,
  tells,
  dismiss,
}: {
  id: string
  tells: Tell[]
  dismiss: (tell: Tell) => void
}) {
  // A still can’t show a pause, a pitch or a phrase.
  const items = tells.filter((t) => t.group !== 'Voice' && t.group !== 'Words').slice(0, 8)
  const keyOf = (t: Tell) => id + tellKey(t)
  const key = items.map(keyOf).join()
  const [busy, setBusy] = useState('')
  const [failed, setFailed] = useState<{ key: string; message: string } | null>(null)
  if (!items.length) return null
  async function ask() {
    setBusy(key)
    setFailed(null)
    try {
      const { looks } = await fetchData<{ looks: Look[] }>(urlFor(id, 'look'), {
        method: 'POST',
        headers: { 'X-Liar-Liar': '1', 'Content-Type': 'application/json' },
        body: JSON.stringify(
          items.map(({ title, detail, start, at, end }) => ({ title, detail, start, at, end })),
        ),
      })
      items.forEach((t, i) => answers.set(keyOf(t), looks.find((look) => look.index === i) ?? null))
    } catch (e) {
      setFailed({ key, message: (e as Error).message })
    } finally {
      setBusy('')
    }
  }
  const looked = items.filter((t) => answers.get(keyOf(t)))
  const pending = items.some((t) => !answers.has(keyOf(t)))
  return (
    <section className="look" aria-label="Second look">
      {looked.length > 0 && (
        <h3>
          <ScanEye size={16} />
          Second look
        </h3>
      )}
      {looked.map((t) => {
        const { visible, seen, ordinary } = answers.get(keyOf(t))!
        return (
          <div key={keyOf(t)}>
            <p>
              <strong>{t.title}</strong>
              <span className={visible === 'Clear' ? 'clear' : visible === 'Partly' ? 'partly' : 'missing'}>
                {visible}
              </span>
            </p>
            <p>{sentence(seen)}</p>
            <p>Everyday reason: {sentence(ordinary)}</p>
            {visible === 'Not visible' && <button onClick={() => dismiss(t)}>Dismiss this tell</button>}
          </div>
        )
      })}
      {pending && (
        <>
          <button className="look-ask" disabled={!!busy} onClick={() => void ask()}>
            <ScanEye size={16} />
            {busy === key ? 'Looking at the frames…' : 'Get a second look'}
          </button>
          <small>Sends up to 12 frames to OpenAI. Astra checks the movement is really there.</small>
          {failed?.key === key && <p role="alert">{failed.message}</p>}
        </>
      )}
    </section>
  )
}
