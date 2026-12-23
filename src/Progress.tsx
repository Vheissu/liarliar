import { useEffect, useRef, useState } from 'react'
import type { Job } from './model'
import { roughly, secondsLeft, track, type Sample } from './timeLeft'

export function Progress({
  job,
  uploading,
  cancel,
}: {
  job?: Job
  uploading: boolean
  cancel?: () => void
}) {
  const samples = useRef<Sample[]>([])
  const [now, tick] = useState(() => Date.now() / 1000)
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now() / 1000), 1000)
    return () => clearInterval(timer)
  }, [])
  // Preparation jumps between fixed marks. Start timing when tracking starts.
  if (job && job.progress > 9)
    samples.current = track(samples.current, { time: Date.now() / 1000, progress: job.progress })
  const left = secondsLeft(samples.current, now)
  const progress = job?.progress ?? 0
  return (
    <div className="progress" role="status">
      <div className="progress-text">
        <strong>{job?.stage || (uploading ? 'Copying the video' : 'Starting analysis')}</strong>
        <span>{job && (job.videoId && job.title === 'YouTube video' ? 'From YouTube' : job.title)}</span>
      </div>
      <span className="progress-left">{left == null ? '' : roughly(left)}</span>
      <span className="number">{Math.floor(progress)}%</span>
      {cancel && <button onClick={cancel}>Cancel</button>}
      <div
        className="progress-track"
        role="progressbar"
        aria-label="Analysis"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.floor(progress)}
      >
        <i style={{ width: progress + '%' }} />
      </div>
    </div>
  )
}
