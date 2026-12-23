import { useCallback, useMemo, useState } from 'react'
import type { Tell } from './tells'

// Detectors get things wrong. A dismissed tell leaves the lists, the charts,
// the score and every export until it’s restored.
export const tellKey = (t: Pick<Tell, 'kind' | 'at'>) => t.kind + '@' + t.at.toFixed(2)

const storage = (id: string) => 'liarliar.dismissed.' + id

function saved(id: string) {
  try {
    const keys: unknown = JSON.parse(localStorage.getItem(storage(id)) ?? '[]')
    if (Array.isArray(keys)) return new Set(keys.filter((k): k is string => typeof k === 'string'))
  } catch {
    /* Storage is blocked or damaged. */
  }
  return new Set<string>()
}

export function useDismissed(id: string, found: Tell[]) {
  const [keys, setKeys] = useState(() => saved(id))
  const change = useCallback(
    (next: Set<string>) => {
      setKeys(next)
      try {
        if (next.size) localStorage.setItem(storage(id), JSON.stringify([...next]))
        else localStorage.removeItem(storage(id))
      } catch {
        /* It still applies for this session. */
      }
    },
    [id],
  )
  const tells = useMemo(
    () => (keys.size ? found.filter((t) => !keys.has(tellKey(t))) : found),
    [found, keys],
  )
  return {
    tells,
    // Only count the ones that would come back in this view.
    count: found.length - tells.length,
    dismiss: useCallback((t: Tell) => change(new Set(keys).add(tellKey(t))), [change, keys]),
    restore: useCallback(() => change(new Set()), [change]),
  }
}
