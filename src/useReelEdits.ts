import { useRef, useState } from 'react'
import { fetchData, urlFor } from './model'
import type { ReelEdits } from './reel'

// Live at player level so closing the picker never cancels a pending save.
export function useReelEdits(id: string, initial: ReelEdits | null) {
  const [edits, setEdits] = useState(initial)
  const [status, setStatus] = useState<'saving' | 'saved' | 'failed' | 'unavailable' | 'idle'>(
    !initial ? 'unavailable' : initial.clips.length || initial.custom.length ? 'saved' : 'idle',
  )
  const queue = useRef<ReelEdits[]>([])
  const writing = useRef(false)

  async function flush() {
    if (writing.current) return
    writing.current = true
    setStatus('saving')
    try {
      while (queue.current.length) {
        const body = JSON.stringify(queue.current[0])
        await fetchData(urlFor(id, 'reel-edits'), {
          method: 'PATCH',
          keepalive: new Blob([body]).size < 65536,
          headers: { 'X-Liar-Liar': '1', 'Content-Type': 'application/json' },
          body,
        })
        queue.current.shift()
      }
      setStatus('saved')
    } catch {
      setStatus('failed')
    } finally {
      writing.current = false
    }
  }

  function save(update: ReelEdits) {
    setEdits((previous) => {
      const byPeak = new Map(previous?.clips.map((item) => [item.peak, item]))
      for (const clip of update.clips) byPeak.set(clip.peak, clip)
      return { ...update, clips: [...byPeak.values()] }
    })
    if (!initial) return
    // Coalesce rapid nudges of the same set of clips behind the current write.
    const pending = queue.current.at(-1)
    if (
      pending &&
      queue.current.length > Number(writing.current) &&
      pending.clips.every((c) => update.clips.some((u) => u.peak === c.peak))
    ) {
      queue.current.pop()
    }
    queue.current.push(update)
    void flush()
  }

  return { edits, save, status, retry: flush }
}
