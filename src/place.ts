import type { Job } from './model'

// The address names the open analysis, so a reload, a bookmark and the back
// button all return to it. The playhead stays in this browser.
export function requestedJob(search: string, jobs: Job[]) {
  const params = new URLSearchParams(search)
  const id = params.get('a')
  const video = params.get('v')
  const ready = jobs.filter((j) => j.state === 'ready')
  if (id === 'sample') return id
  return (
    ready.find((j) => j.id === id) ??
    (video ? ready.find((j) => j.videoId === video) : undefined) ??
    ready[0]
  )?.id
}

export function addressFor(href: string, id: string) {
  const url = new URL(href)
  if (url.searchParams.get('a') !== id) {
    // A link to a video names no analysis yet, so its focus still applies.
    // Otherwise both belong to the analysis being left.
    if (url.searchParams.has('a')) {
      url.searchParams.delete('focus')
      url.searchParams.delete('v')
    }
    url.searchParams.set('a', id)
  }
  return url.href
}

const key = (id: string) => 'liarliar.time.' + id

export function savedTime(id: string, duration: number) {
  try {
    const time = Number.parseFloat(localStorage.getItem(key(id)) ?? '')
    return time >= 0 && time < duration - 1 ? time : null
  } catch {
    return null
  }
}

export function saveTime(id: string, time: number) {
  try {
    localStorage.setItem(key(id), time.toFixed(3))
  } catch {
    /* Private browsing can block storage. */
  }
}

export function forget(id: string) {
  try {
    localStorage.removeItem(key(id))
    localStorage.removeItem('liarliar.focus.' + id)
    localStorage.removeItem('liarliar.baseline.' + id)
    localStorage.removeItem('liarliar.dismissed.' + id)
  } catch {
    /* Storage may be unavailable. */
  }
}
