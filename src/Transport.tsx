import {
  Captions,
  Maximize,
  Minimize,
  Pause,
  Play,
  StepBack,
  StepForward,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { timecode } from './model'

export function Transport({
  playing,
  time,
  duration,
  frame,
  frames,
  muted,
  rate,
  captions,
  full,
  toggle,
  step,
  mute,
  setRate,
  showCaptions,
  fullscreen,
}: {
  playing: boolean
  time: number
  duration: number
  frame: number
  frames: number
  muted: boolean
  rate: number
  // Null when there is no transcript to show.
  captions: boolean | null
  full: boolean
  toggle: () => void
  step: (n: number) => void
  mute: () => void
  setRate: (n: number) => void
  showCaptions: (on: boolean) => void
  fullscreen: () => void
}) {
  return (
    <div className="transport">
      <button
        className="play"
        onClick={toggle}
        aria-label={playing ? 'Pause' : 'Play'}
        title={playing ? 'Pause (Space)' : 'Play (Space)'}
      >
        {playing ? <Pause size={19} fill="currentColor" /> : <Play size={19} fill="currentColor" />}
      </button>
      <button aria-label="Previous frame" title="Previous frame (,)" onClick={() => step(-1)}>
        <StepBack size={19} fill="currentColor" />
      </button>
      <button aria-label="Next frame" title="Next frame (.)" onClick={() => step(1)}>
        <StepForward size={19} fill="currentColor" />
      </button>
      <span className="time">
        <strong>{timecode(time)}</strong> / {timecode(duration)}
      </span>
      <span className="frame-no">Frame {String(frame + 1).padStart(String(frames).length, '0')}</span>
      <span className="grow" />
      <button
        title={muted ? 'Unmute (M)' : 'Mute (M)'}
        aria-label={muted ? 'Unmute' : 'Mute'}
        onClick={mute}
      >
        {muted ? <VolumeX /> : <Volume2 />}
      </button>
      <label className="speed" title="Playback speed">
        {rate}×
        <select aria-label="Playback speed" value={rate} onChange={(e) => setRate(+e.target.value)}>
          {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2].map((n) => (
            <option value={n} key={n}>
              {n}×
            </option>
          ))}
        </select>
      </label>
      {captions !== null && (
        <button
          title="Captions (C)"
          aria-label="Captions"
          aria-pressed={captions}
          onClick={() => showCaptions(!captions)}
        >
          <Captions />
        </button>
      )}
      <button title="Full screen (F)" aria-label="Full screen" onClick={fullscreen}>
        {full ? <Minimize /> : <Maximize />}
      </button>
    </div>
  )
}
