import type { Behaviour, Focus, SpeakerTurn } from './behaviour'
import { Activity, Eye, PersonStanding, ScanFace } from 'lucide-react'

export const tracks = {
  pitch: { title: 'Voice pitch', unit: 'Hz', colour: '#64efbd', icon: Activity, col: 1, floor: 45 },
  eyes: { title: 'Eye movement', unit: '%', colour: '#74bdff', icon: Eye, col: 2, floor: 6 },
  head: { title: 'Head rotation', unit: '°', colour: '#ffc076', icon: ScanFace, col: 3, floor: 8 },
  body: { title: 'Body movement', unit: '%/s', colour: '#ff849c', icon: PersonStanding, col: 4, floor: 10 },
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
export type Finding = 'supported' | 'mixed' | 'contradicted' | 'unresolved'
export interface Check {
  start: number
  end: number
  claim: string
  finding: Finding
  explanation: string
  sources: string[]
}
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
  duration: number
  width: number
  height: number
  startAt: number
  poster?: boolean
  checks: Check[]
  moments: Moment[]
  transcript: Segment[]
  warnings: string[]
}
export interface Analysis {
  report: Report
  signals: Signals
  landmarks: Uint16Array
}
export interface HistoryData {
  jobs: Job[]
  hasKey: boolean
  model: string
}
export const sampleURL =
  'https://commons.wikimedia.org/wiki/File:PRISM_-_Snowden_Interview_-_Laura_Poitras_HQ.webm'

export function timecode(time: number, decimals = false) {
  const seconds = Math.max(0, time)
  const hh = Math.floor(seconds / 3600)
  const mm = Math.floor(seconds / 60) % 60
  const ss = Math.floor(seconds) % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return (
    (hh ? hh + ':' : '') +
    pad(mm) +
    ':' +
    pad(ss) +
    (decimals ? '.' + pad(Math.floor(seconds * 100) % 100) : '')
  )
}

export function formatValue(metric: Metric, v: number | null) {
  if (v == null) return '–'
  return v.toFixed(metric === 'pitch' ? 0 : 1).replace('-', '−')
}

export function atTime(frames: Frame[], time: number) {
  let first = 0,
    last = frames.length
  while (first + 1 < last) {
    const mid = (first + last) >> 1
    if (frames[mid][0] <= time + 0.00001) first = mid
    else last = mid
  }
  return first
}

export const urlFor = (id: string, asset: string) => '/api/analyses/' + id + '/' + asset

export async function fetchData<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, options)
  if (!res.ok) {
    const error = await res.json().catch(() => ({}))
    throw new Error(typeof error.detail === 'string' ? error.detail : 'Couldn’t load this analysis.')
  }
  return res.json()
}

export async function loadAnalysis(id: string, signal: AbortSignal): Promise<Analysis> {
  const [report, signals, buffer] = await Promise.all([
    fetchData<Report>(urlFor(id, 'report.json'), { signal }),
    fetchData<Signals>(urlFor(id, 'signals.json'), { signal }),
    fetch(urlFor(id, 'landmarks.bin'), { signal }).then((r) => {
      if (!r.ok) throw new Error('Couldn’t load face tracking data.')
      return r.arrayBuffer()
    }),
  ])
  const landmarks = new Uint16Array(buffer)
  if (landmarks.length !== signals.frames.length * signals.points.length * 2) {
    throw new Error('The tracking data is incomplete. Run the analysis again.')
  }
  return { report, signals, landmarks }
}

export function risk(checks: Check[]) {
  const review = checks.filter((item) => item.finding !== 'supported').length
  return {
    review,
    total: checks.length,
    score: checks.length ? Math.round((100 * review) / checks.length) : null,
  }
}

export function exportData(
  analysis: Analysis,
  kind: 'report' | 'frames' | 'text',
  behaviour: Behaviour,
  focus: Focus | null,
  mask: Uint8Array,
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
            definition:
              'Zero-based frames, start inclusive and end exclusive. Source checks cover the full recording.',
          },
          behaviour: {
            definition:
              'Distinct sustained shifts in two seconds relative to recent readings. No measure of honesty.',
            scope: behaviour.labelled
              ? 'Speaker turn and continuous shot'
              : 'Continuous shot, movement only',
            clusters: behaviour.clusters,
          },
          claimRisk: {
            ...risk(report.checks),
            definition: 'Percent of selected claims needing review. Excludes all physical signals.',
          },
        },
        null,
        2,
      ),
    frames: () =>
      'time_seconds,pitch_hz,iris_percent,head_yaw_degrees,shoulder_percent_per_second,cut,in_focus,speaker,signal_shifts,shifted_signals\n' +
      signals.frames
        .map((f, i) => {
          const reading = behaviour.readings[i]
          return [
            ...f,
            focus ? mask[i] : '',
            reading?.speaker,
            reading?.count,
            reading?.signals
              .filter((s) => s.shifted)
              .map((s) => s.metric)
              .join('|'),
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
