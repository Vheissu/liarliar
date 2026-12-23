// Estimate the time left from the recent pace, not the average since the
// start. Downloading and tracking move at very different speeds.
export type Sample = { time: number; progress: number }

export function track(samples: Sample[], next: Sample, windowSeconds = 45): Sample[] {
  const last = samples.at(-1)
  // A lower number means a new job.
  const kept = last && next.progress < last.progress ? [] : samples
  if (kept.at(-1)?.progress === next.progress) return kept
  const all = [...kept, next]
  const first = all.findIndex((s) => next.time - s.time <= windowSeconds)
  return all.slice(Math.max(0, first - 1))
}

export function secondsLeft(samples: Sample[], now: number) {
  const first = samples[0],
    last = samples.at(-1)
  if (!first || !last || samples.length < 3 || last.time - first.time < 4) return null
  const pace = (last.progress - first.progress) / (last.time - first.time)
  if (pace <= 0) return null
  return Math.max(0, (100 - last.progress) / pace - (now - last.time))
}

export function roughly(seconds: number) {
  if (seconds < 20) return 'A few seconds left'
  if (seconds < 55) return 'Less than a minute left'
  const minutes = Math.round(seconds / 60)
  return 'About ' + minutes + (minutes === 1 ? ' minute' : ' minutes') + ' left'
}
