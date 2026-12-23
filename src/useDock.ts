import { useCallback, useEffect, useState, type RefObject } from 'react'

// Float the video in a corner once its place on the page has scrolled away.
// Closing it lasts until the full player comes back into view.
export function useDock(stage: RefObject<HTMLElement | null>) {
  const [away, setAway] = useState(false)
  const [closed, setClosed] = useState(false)
  useEffect(() => {
    const el = stage.current
    if (!el) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        const above = entry.boundingClientRect.bottom < innerHeight / 2
        const gone = above && entry.intersectionRatio < 0.3
        setAway(gone)
        if (!gone) setClosed(false)
      },
      { threshold: [0, 0.3, 0.6] },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [stage])
  return { docked: away && !closed, undock: useCallback(() => setClosed(true), []) }
}

// Details open beside the list when there is a column for them.
export function useWide(query = '(min-width: 1081px)') {
  const [wide, setWide] = useState(() => matchMedia(query).matches)
  useEffect(() => {
    const media = matchMedia(query)
    const change = () => setWide(media.matches)
    media.addEventListener('change', change)
    return () => media.removeEventListener('change', change)
  }, [query])
  return wide
}
