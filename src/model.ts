import type { ReelEdits } from './reel'
import { rules, breakdown, type Risk } from './risk'
import { patterns, type Combination, type WindowSeconds } from './combinations'
import { trackEyes, type EyeTrack } from './eyes'
import { palette } from './palette'
import { timecode } from './frames'
import type { Reaction } from './questions'
import type { Tell } from './tells'
import type { Behaviour, Focus, SpeakerTurn } from './behaviour'
import { Activity, Eye, PersonStanding, ScanFace } from 'lucide-react'

export const tracks = {
  pitch: { title: 'Voice pitch', unit: 'Hz', colour: palette.Voice.ink, icon: Activity, col: 1, floor: 45 },
  eyes: { title: 'Eye movement', unit: '%', colour: palette.Eyes.ink, icon: Eye, col: 2, floor: 6 },
  head: { title: 'Head rotation', unit: '°', colour: palette.Face.ink, icon: ScanFace, col: 3, floor: 8 },
  body: {
    title: 'Body movement',
    unit: '%/s',
    colour: palette.Body.ink,
    icon: PersonStanding,
    col: 4,
    floor: 10,
  },
} as const
export type Metric = keyof typeof tracks
export const metrics = Object.keys(tracks) as Metric[]
export type Frame = [number, ...Array<number | null>]
export type Signals = { frames: Frame[]; wave: number[]; points: number[] }
export interface Moment {
  start: number
  metric: Metric
  before: number
  after: number
  note: string
}
// A question shown on screen during a hot seat recording.
export type Asked = { start: number; text: string; control: boolean }
export type Answer = { word: string; start: number; end: number; segment: number }
export interface Segment {
  speaker?: string
  start: number
  end: number
  text: string
}
export interface Job {
  id: string
  title: string
  created: number
  videoId: string
  date: string
  channel: string
  progress: number
  stage: string
  duration?: number
  state: 'working' | 'error' | 'ready'
}
export interface Report extends Job {
  speakerTurns?: SpeakerTurn[]
  examples?: number[]
  // The warm-up from a hot seat recording, in seconds.
  baseline?: [number, number]
  questions?: Asked[]
  answers?: Answer[]
  duration: number
  width: number
  height: number
  startAt: number
  poster?: boolean
  moments: Moment[]
  transcript: Segment[]
  warnings: string[]
}
// Someone the tracker followed, with one clear frame to show them by.
export type Person = { at: number; seconds: number; ranges: [number, number][] }
// What Astra saw when it compared a flagged movement with the frames.
export type Look = {
  title: string
  at: number
  visible: 'Clear' | 'Partly' | 'Not visible'
  seen: string
  ordinary: string
}
export interface Analysis {
  reelEdits: ReelEdits | null
  looks: Look[]
  // Null when nobody has looked yet.
  people: Person[] | null
  report: Report
  signals: Signals
  landmarks: Uint16Array
  eyes: EyeTrack
}
export interface HistoryData {
  jobs: Job[]
  hasKey: boolean
  model: string
}
export const sampleURL =
  'https://commons.wikimedia.org/wiki/File:PRISM_-_Snowden_Interview_-_Laura_Poitras_HQ.webm'

export function formatValue(metric: Metric, v: number | null) {
  if (v == null) return '–'
  return v.toFixed(metric === 'pitch' ? 0 : 1).replace('-', '−')
}

export { atTime, timecode } from './frames'

export const urlFor = (id: string, asset: string) => '/api/analyses/' + id + '/' + asset

export async function fetchData<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, options)
  if (!res.ok) {
    const error = await res.json().catch(() => ({}))
    throw new Error(typeof error.detail === 'string' ? error.detail : 'Couldn’t load this analysis.')
  }
  return res.json()
}

// Answers Astra already gave. This never sends anything.
export const savedLooks = (id: string, signal?: AbortSignal) =>
  fetchData<{ looks: Look[] }>(urlFor(id, 'look'), { signal }).then(
    ({ looks }) => looks,
    () => [],
  )

export async function loadAnalysis(id: string, signal: AbortSignal): Promise<Analysis> {
  const [report, signals, reelEdits, { people }, looks, buffer] = await Promise.all([
    fetchData<Report>(urlFor(id, 'report.json'), { signal }),
    fetchData<Signals>(urlFor(id, 'signals.json'), { signal }),
    fetchData<ReelEdits>(urlFor(id, 'reel-edits'), { signal }).catch(() => null),
    fetchData<{ people: Person[] | null }>(urlFor(id, 'people'), { signal }).catch(() => ({ people: [] })),
    savedLooks(id, signal),
    fetch(urlFor(id, 'landmarks.bin'), { signal }).then((r) => {
      if (!r.ok) throw new Error('Couldn’t load face tracking data.')
      return r.arrayBuffer()
    }),
  ])
  const landmarks = new Uint16Array(buffer)
  if (landmarks.length !== signals.frames.length * signals.points.length * 2) {
    throw new Error('The tracking data is incomplete. Run the analysis again.')
  }
  const data = { report, signals, landmarks }
  return { ...data, reelEdits, people, looks, eyes: trackEyes(data) }
}

export function exportData(
  analysis: Analysis,
  kind: 'report' | 'frames' | 'text',
  behaviour: Behaviour,
  focus: Focus | null,
  mask: Uint8Array,
  tells: Tell[],
  risk: Risk,
  questions: Reaction[],
  combinations: { windowSeconds: WindowSeconds; items: Combination[] },
) {
  const { report, signals } = analysis
  const data = {
    report: () =>
      JSON.stringify(
        {
          ...report,
          focus: focus && {
            examples: focus.examples,
            frameRanges: focus.ranges,
            definition: 'Zero-based frames, start inclusive and end exclusive.',
          },
          tells,
          lieRisk: {
            definition:
              'Game points from 0 to 100 based on movement and timing. No calibrated probability.',
            windowSeconds: risk.seconds,
            rules,
            peaks: risk.peaks.map((index) => ({
              time: signals.frames[index][0],
              score: risk.scores[index],
              tells: risk.drivers[index]?.tells.map((t) => ({ title: t.title, time: t.at })) ?? [],
              patterns: risk.drivers[index]?.patterns ?? [],
              points: breakdown(risk, index, behaviour.readings[index]?.count ?? 0),
            })),
          },
          questions: {
            definition:
              'Different tells that start within five seconds of a question. Two or more make a cluster. Times are in seconds.',
            source: 'Houston, Floyd and Carnicero, Spy the Lie (2012)',
            items: questions.map(
              ({ number, start, end, text, control, reply, delay, peak, visible, tells }) => ({
                number,
                start,
                end,
                text,
                ...(control ? { warmUp: true } : {}),
                reply: reply?.text ?? null,
                replyAfter: delay ?? null,
                faceInView: visible,
                peakLieRisk: peak < 0 ? null : peak,
                signs: tells.map((t) => ({ title: t.title, time: t.at })),
              }),
            ),
          },
          combinations: {
            ...combinations,
            definition: combinations.windowSeconds
              ? 'Tell markers within the selected window in one continuous shot. Times and shared window length are in seconds.'
              : 'Tell windows with a shared interval in one continuous shot. Times and overlap are in seconds.',
            sources: Object.fromEntries(
              [...new Set(combinations.items.flatMap((c) => c.patterns))].map((id) => [id, patterns[id]]),
            ),
          },
          behaviour: {
            definition:
              'Distinct sustained shifts in two seconds relative to the baseline, or to recent readings without one. No measure of honesty.',
            baseline: behaviour.baseline,
            scope: behaviour.labelled
              ? 'Speaker turn and continuous shot'
              : 'Continuous shot, movement only',
            clusters: behaviour.clusters,
          },
        },
        null,
        2,
      ),
    frames: () =>
      'time_seconds,pitch_hz,iris_percent,head_yaw_degrees,shoulder_percent_per_second,cut,left_wrist_percent_per_second,right_wrist_percent_per_second,left_shoulder_height_percent,right_shoulder_height_percent,hand_distance_percent,head_pitch_degrees,blink_closure,lip_press,jaw_open,in_focus,speaker,signal_shifts,shifted_signals,iris_x_percent,iris_y_percent,lie_risk_points\n' +
      signals.frames
        .map((f, i) => {
          const reading = behaviour.readings[i]
          return [
            ...Array.from({ length: 15 }, (_, j) => f[j]),
            focus ? mask[i] : '',
            reading?.speaker,
            reading?.count,
            reading?.signals
              .filter((s) => s.shifted)
              .map((s) => s.metric)
              .join('|'),
            analysis.eyes[i]?.x.toFixed(2),
            analysis.eyes[i]?.y.toFixed(2),
            risk.scores[i] < 0 ? '' : risk.scores[i],
          ].join(',')
        })
        .join('\n'),
    text: () => report.transcript.map((s) => '[' + timecode(s.start) + '] ' + s.text).join('\n'),
  }[kind]()
  const ext = { report: 'json', frames: 'csv', text: 'txt' }[kind]
  const url = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'liar-liar-' + (report.videoId || report.id) + '.' + ext
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
