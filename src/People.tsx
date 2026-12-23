import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, UserRoundSearch, UsersRound } from 'lucide-react'
import { atTime, fetchData, timecode, urlFor, type Analysis, type Person } from './model'
import type { useFocus } from './Focus'
import { portraits } from './stills'
import './people.css'

const within = (ranges: [number, number][], index: number) =>
  ranges.some(([a, b]) => a <= index && index < b)

const onScreen = (seconds: number) =>
  seconds >= 90 ? Math.round(seconds / 60) + ' min' : Math.round(seconds) + ' s'

export function usePeople(data: Analysis) {
  const { id } = data.report
  const [people, setPeople] = useState(data.people)
  const [faces, setFaces] = useState<Map<number, string>>(new Map())
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle')
  useEffect(() => {
    if (!people || people.length < 2) return
    let stale = false
    const indices = people.map((p) => atTime(data.signals.frames, p.at))
    portraits(data, indices)
      .then((images) => !stale && setFaces(new Map(people.map((p, i) => [p.at, images.get(indices[i])!]))))
      .catch(() => {
        /* The times still tell them apart. */
      })
    return () => {
      stale = true
    }
  }, [people, data])
  async function find() {
    setState('busy')
    try {
      const found = await fetchData<{ people: Person[] }>(urlFor(id, 'people'), {
        method: 'POST',
        headers: { 'X-Liar-Liar': '1' },
      })
      setPeople(found.people)
      setState('idle')
    } catch {
      setState('failed')
    }
  }
  return { people, faces, state, find }
}

export const isKnown = (people: Person[] | null, frame: number) =>
  !!people && people.length > 1 && people.some((p) => within(p.ranges, frame))

// Everyone on screen, so choosing who to follow takes one click.
export function PeopleBar({
  data,
  cast,
  control,
  current,
}: {
  data: Analysis
  cast: ReturnType<typeof usePeople>
  control: ReturnType<typeof useFocus>
  current: number
}) {
  const { people, faces, state, find } = cast
  const { focus, busy } = control
  if (people === null && data.report.id !== 'sample')
    return (
      <button className="people-find" disabled={state === 'busy'} onClick={() => void find()}>
        <UserRoundSearch size={16} />
        {state === 'busy'
          ? 'Finding everyone on screen…'
          : state === 'failed'
            ? 'Couldn’t find the people here. Try again'
            : 'Find the people in this video'}
      </button>
    )
  if (!people || people.length < 2) return null
  const example = focus && atTime(data.signals.frames, focus.examples[0])
  return (
    <div className="people" role="group" aria-label="Who to follow">
      <button aria-pressed={!focus && !busy} disabled={busy} onClick={control.clear}>
        <span className="people-face">
          <UsersRound size={17} />
        </span>
        Everyone
      </button>
      {people.map((p) => {
        const chosen = example != null && within(p.ranges, example)
        const image = faces.get(p.at)
        return (
          <button
            key={p.at}
            aria-pressed={chosen}
            aria-label={'Follow the person on screen for ' + onScreen(p.seconds)}
            title={'First clear view at ' + timecode(p.at)}
            disabled={busy}
            className={within(p.ranges, current) ? 'live' : ''}
            onClick={() => !chosen && void control.apply(p.at.toFixed(4), true)}
          >
            <span className="people-face">{image && <img src={image} alt="" />}</span>
            <span className="number">{onScreen(p.seconds)}</span>
          </button>
        )
      })}
    </div>
  )
}

export function Appearances({
  ranges,
  frames,
  current,
  jump,
}: {
  ranges: [number, number][]
  frames: Analysis['signals']['frames']
  current: number
  jump: (t: number) => void
}) {
  const index = ranges.findIndex(([a, b]) => a <= current && current < b)
  const next = ranges.findIndex(([a]) => a > current)
  const previous = index < 0 ? (next < 0 ? ranges.length - 1 : next - 1) : index - 1
  const go = (n: number) => jump(frames[ranges[n][0]][0] + 0.0001)
  return (
    <div className="appearances">
      <button aria-label="Previous appearance" disabled={previous < 0} onClick={() => go(previous)}>
        <ChevronLeft size={17} />
      </button>
      <span>{index >= 0 ? index + 1 + ' of ' + ranges.length : ranges.length + ' matches'}</span>
      <button aria-label="Next appearance" disabled={next < 0} onClick={() => go(next)}>
        <ChevronRight size={17} />
      </button>
    </div>
  )
}
