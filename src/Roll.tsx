import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as Press,
} from 'react'
import { Minus, Play, Plus } from 'lucide-react'
import type { Focus } from './behaviour'
import { excerpt } from './behaviour'
import { finish, onset, type WindowSeconds } from './combinations'
import { groupCounts } from './chartData'
import { timecode, type Analysis, type Frame } from './model'
import { isCluster, type Reaction } from './questions'
import type { Moment, Risk } from './risk'
import { clampZoom, loudness, maxZoom, peaks, roomyFlags, ticks, tickStep, zoomAround } from './rollScale'
import { groups } from './TellReview'
import { filterTells, parentGroup, type Tell, type TellGroup } from './tells'
import './roll.css'

const lanes = Object.keys(groups) as TellGroup[]
export const riskColour = (n: number) =>
  n < 0 ? '#9daab3' : n >= 70 ? '#ff8f7d' : n >= 35 ? '#ffc56e' : '#76f4bf'

type Tip = { at: number; title: string; time: number; note?: string; colour: string }
type Show = (tip: Tip | null) => void
const percent = (t: number, duration: number) => (100 * t) / duration + '%'

const Lane = memo(function Lane({
  group,
  tells,
  duration,
  active,
  pick,
  show,
  lines,
}: {
  group: TellGroup
  tells: Tell[]
  duration: number
  active?: Tell
  pick: (tell: Tell) => void
  show: Show
  lines: Analysis['report']['transcript']
}) {
  const { colour } = groups[group]
  return (
    <div className="roll-lane" style={{ color: colour }}>
      {tells.map((t) => {
        const a = onset(t),
          b = Math.max(finish(t), t.at)
        return (
          <button
            key={t.kind + t.at}
            tabIndex={-1}
            className={t === active ? 'roll-mark active' : 'roll-mark'}
            style={{ left: percent(a, duration), width: percent(b - a, duration) }}
            onClick={() => pick(t)}
            onPointerDown={(e) => e.stopPropagation()}
            onPointerEnter={() =>
              show({
                at: t.at,
                time: t.at,
                title: t.title,
                note: t.phrase ? '“' + t.phrase + '”' : excerpt(lines, t.at),
                colour: groups[group].ink,
              })
            }
            onPointerLeave={() => show(null)}
          >
            <i style={{ left: (100 * (t.at - a)) / Math.max(b - a, 0.001) + '%' }} />
          </button>
        )
      })}
    </div>
  )
})

const Flags = memo(function Flags({
  items,
  duration,
  roomy,
  ask,
  show,
}: {
  items: Reaction[]
  duration: number
  roomy: Set<number>
  ask: (r: Reaction) => void
  show: Show
}) {
  return (
    <div className="roll-flags">
      {items.map((q, i) => (
        <button
          key={q.end}
          tabIndex={-1}
          className={
            'roll-flag' +
            (q.control ? ' warm-up' : isCluster(q) ? ' hot' : '') +
            (roomy.has(i) ? '' : ' slim')
          }
          style={{ left: percent(q.end, duration) }}
          onClick={() => ask(q)}
          onPointerDown={(e) => e.stopPropagation()}
          onPointerEnter={() =>
            show({
              at: q.end,
              time: q.end,
              title: (q.control ? 'Warm-up ' : 'Question ') + q.number,
              note: q.text,
              colour: q.control ? '#76f4bf' : isCluster(q) ? '#ff9a88' : '#d5dee3',
            })
          }
          onPointerLeave={() => show(null)}
        >
          {q.number}
        </button>
      ))}
    </div>
  )
})

// One canvas covers the visible paper. It redraws on scroll and zoom, so an
// hour at the closest zoom never needs a canvas 400,000 pixels wide.
function useInk(
  canvas: React.RefObject<HTMLCanvasElement | null>,
  { wave, frames, risk, duration }: { wave: number[]; frames: Frame[]; risk: Risk; duration: number },
  view: { width: number; zoom: number; scroll: number },
) {
  const { width, zoom, scroll } = view
  const bars = Math.max(1, Math.floor(width / 3))
  const step = wave.length / zoom / bars
  const [quiet, loud] = useMemo(() => loudness(wave, step), [wave, step])
  useLayoutEffect(() => {
    const el = canvas.current
    const ctx = el?.getContext('2d')
    if (!el || !ctx || !width) return
    const height = el.clientHeight
    const waveHeight = 40
    const dpr = window.devicePixelRatio || 1
    el.width = Math.round(width * dpr)
    el.height = Math.round(height * dpr)
    ctx.scale(dpr, dpr)
    const full = width * zoom
    const start = (scroll / full) * duration
    const length = duration / zoom

    const from = (scroll / full) * wave.length
    ctx.fillStyle = '#dbe5ea'
    for (let i = 0; i < bars; i++) {
      const at = from + i * step
      const a = Math.floor(at)
      const b = Math.max(a + 1, Math.floor(at + step))
      let level = 0
      if (step < 1) {
        // The zoom has outrun the saved samples. Slide between two of them.
        const next = wave[a + 1] ?? 0
        level = (wave[a] ?? 0) + (next - (wave[a] ?? 0)) * (at - a)
      } else {
        for (let j = a; j < b; j++) level += wave[j] ?? 0
        level /= b - a
      }
      const share = Math.max(0, Math.min(1, (level - quiet) / (loud - quiet)))
      const size = Math.max(1.5, share * (waveHeight - 6))
      ctx.fillRect(i * 3, (waveHeight - size) / 2, 1.8, size)
    }

    const columns = peaks(risk.scores, frames, start, length, Math.ceil(width))
    const y = (score: number) => height - 2 - (score / 100) * (height - waveHeight - 10)
    const tint = ctx.createLinearGradient(0, y(0), 0, y(100))
    tint.addColorStop(0, '#5fe0b1')
    tint.addColorStop(0.3, '#8fe8b9')
    tint.addColorStop(0.5, '#ffc56e')
    tint.addColorStop(0.78, '#ff8f7d')
    ctx.fillStyle = '#7d8c9540'
    for (let x = 0; x < columns.length; x += 5) if (columns[x] < 0) ctx.fillRect(x, height - 3, 2, 1.5)
    ctx.beginPath()
    const area = new Path2D()
    let last = -1
    for (let x = 0; x < columns.length; x++) {
      const i = columns[x]
      if (i < 0) continue
      const joined = last >= 0 && x - last < 3 && risk.runs[i] === risk.runs[columns[last]]
      const top = y(risk.scores[i])
      if (joined) ctx.lineTo(x, top)
      else {
        if (last >= 0) area.lineTo(last + 0.5, y(0))
        ctx.moveTo(x, top)
        area.moveTo(x, y(0))
      }
      area.lineTo(x, top)
      last = x
    }
    if (last >= 0) area.lineTo(last + 0.5, y(0))
    ctx.fillStyle = tint
    ctx.globalAlpha = 0.24
    ctx.fill(area)
    ctx.globalAlpha = 1
    ctx.strokeStyle = tint
    ctx.lineWidth = 1.5
    ctx.lineJoin = 'round'
    ctx.stroke()
  }, [canvas, wave, frames, risk, duration, width, zoom, scroll, bars, step, quiet, loud])
}

// Pins sit at their own score. A close neighbour moves to a free height and
// keeps a stem to the spike it names.
function pinLevels(top: number[], risk: Risk, x: (i: number) => number) {
  const levels: number[] = []
  for (const i of top) {
    const score = risk.scores[i]
    const free = (level: number) =>
      levels.every((v, j) => Math.abs(level - v) >= 32 || Math.abs(x(i) - x(top[j])) > 23)
    const heights = [2, 34, 66, 98].sort((a, b) => Math.abs(score - a) - Math.abs(score - b))
    levels.push(free(score) ? score : (heights.find(free) ?? score))
  }
  return levels
}

const momentName = (risk: Risk, i: number) =>
  risk.drivers[i]?.tells.map((t) => t.title).join(', ') ?? 'Signal shifts'

export function momentAround(risk: Risk, frames: Frame[], index: number): Moment {
  const at = frames[index][0],
    items = risk.drivers[index]?.tells ?? []
  return {
    at,
    start: Math.min(at, ...items.map((t) => t.start)),
    end: Math.max(at, ...items.map((t) => t.end)),
  }
}

export function Roll({
  data,
  time,
  playing,
  seek,
  jump,
  pick,
  ask,
  replay,
  focus,
  tells,
  filter,
  choose,
  active,
  risk,
  change,
  questions,
  band,
  baseline,
}: {
  data: Analysis
  time: number
  playing: boolean
  seek: (time: number) => void
  jump: (time: number) => void
  pick: (tell: Tell) => void
  ask: (question: Reaction) => void
  replay: (moment: Moment) => void
  focus: Focus | null
  tells: Tell[]
  filter: string
  choose: (name: string) => void
  active?: Tell
  risk: Risk
  change: (seconds: WindowSeconds) => void
  questions: Reaction[]
  band: { start: number; end: number } | null
  baseline: { start: number; end: number } | null
}) {
  const {
    report: { duration, transcript },
    signals: { frames, wave },
  } = data
  const paper = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [zoom, setZoom] = useState(1)
  const [scroll, setScroll] = useState(0)
  const [width, setWidth] = useState(0)
  const [over, setOver] = useState<number | null>(null)
  const [tip, show] = useState<Tip | null>(null)
  const next = useRef<number | null>(null)
  const following = useRef(true)
  const before = useRef(time)
  const full = width * zoom
  const second = full / duration

  useInk(canvas, { wave, frames, risk, duration }, { width, zoom, scroll })

  useLayoutEffect(() => {
    const el = paper.current!
    const observer = new ResizeObserver(() => setWidth(el.clientWidth))
    observer.observe(el)
    setWidth(el.clientWidth)
    return () => observer.disconnect()
  }, [])

  const zoomTo = useCallback(
    (value: number, x?: number) => {
      const el = paper.current!
      const target = clampZoom(value, duration)
      // The buttons zoom on the playhead when it’s in view.
      const playhead = (time / duration) * el.clientWidth * zoom - el.scrollLeft
      const centre = x ?? (playhead >= 0 && playhead <= el.clientWidth ? playhead : el.clientWidth / 2)
      next.current = zoomAround(zoom, target, el.scrollLeft, centre, el.clientWidth)
      setZoom(target)
    },
    [duration, time, zoom],
  )
  useLayoutEffect(() => {
    if (next.current == null) return
    paper.current!.scrollLeft = next.current
    setScroll(paper.current!.scrollLeft)
    next.current = null
  }, [zoom])

  // A pinch arrives as a wheel event with Ctrl held. React listens passively,
  // so take this one directly to stop the whole page from zooming.
  const wheel = useRef<(e: WheelEvent) => void>(() => {})
  wheel.current = (e) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault()
      const x = e.clientX - paper.current!.getBoundingClientRect().left
      zoomTo(zoom * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.01)), x)
    } else if (e.deltaX) following.current = false
  }
  useEffect(() => {
    const el = paper.current!
    const listen = (e: WheelEvent) => wheel.current(e)
    el.addEventListener('wheel', listen, { passive: false })
    return () => el.removeEventListener('wheel', listen)
  }, [])

  // Zoomed in, the paper runs under the pen like a chart recorder. Scrolling
  // away during playback lets go until the next jump.
  useLayoutEffect(() => {
    const el = paper.current!
    if (Math.abs(time - before.current) > 0.5) following.current = true
    before.current = time
    if (zoom === 1 || !following.current) return
    const x = (time / duration) * el.clientWidth * zoom
    const inView = x - el.scrollLeft
    if (inView < 0 || inView > el.clientWidth) el.scrollLeft = x - el.clientWidth * 0.35
    else if (playing && inView > el.clientWidth * 0.5) el.scrollLeft = x - el.clientWidth * 0.5
  }, [time, playing, zoom, duration])

  const place = (e: Press) => {
    const box = e.currentTarget.getBoundingClientRect()
    return Math.max(0, Math.min(duration, ((e.clientX - box.left) / box.width) * duration))
  }
  const byGroup = useMemo(() => {
    const map = new Map<TellGroup, Tell[]>(lanes.map((g) => [g, []]))
    for (const t of tells) map.get(t.group)!.push(t)
    return map
  }, [tells])
  const totals = useMemo(() => groupCounts(tells), [tells])
  const step = tickStep(duration / zoom, width || 1000)
  const labels = useMemo(() => ticks(duration, step), [duration, step])
  const roomy = useMemo(
    () =>
      roomyFlags(
        questions.map((q) => q.end),
        second,
      ),
    [questions, second],
  )
  const top = risk.peaks.slice(0, 3)
  const levels = pinLevels(top, risk, (i) => frames[i][0] * second)
  const parent = parentGroup(filter)
  const at = percent(time, duration)
  const bubble = tip ?? (over == null ? null : { at: over, time: over, title: '', colour: '#fff' })

  return (
    <section className="roll" aria-label="Chart roll">
      <div className="roll-head">
        <h2>Top moments</h2>
        <div className="roll-top">
          {!top.length && <span className="quiet">No peaks in this selection</span>}
          {top.map((i, n) => (
            <span key={i} className="roll-chip" aria-current={Math.abs(frames[i][0] - time) < 0.02}>
              <button onClick={() => jump(frames[i][0] + 0.0001)} title={momentName(risk, i)}>
                <i>{n + 1}</i>
                <strong style={{ color: riskColour(risk.scores[i]) }}>{risk.scores[i]}</strong>
                <span className="number">{timecode(frames[i][0])}</span>
              </button>
              <button
                aria-label={'Replay top moment ' + (n + 1)}
                title="Replay"
                onClick={() => replay(momentAround(risk, frames, i))}
              >
                <Play size={12} fill="currentColor" />
              </button>
            </span>
          ))}
        </div>
        <label className="roll-window">
          <span>Group tells</span>
          <select
            value={risk.seconds}
            aria-label="Group tells"
            onChange={(e) => change(+e.target.value as WindowSeconds)}
          >
            <option value="0">that overlap</option>
            <option value="2">within 2 s</option>
            <option value="4">within 4 s</option>
          </select>
        </label>
        <div className="roll-zoom">
          <button aria-label="Zoom out" disabled={zoom <= 1} onClick={() => zoomTo(zoom / 2)}>
            <Minus size={15} />
          </button>
          <button
            className="number"
            title="Show the whole recording"
            disabled={zoom <= 1}
            onClick={() => zoomTo(1)}
          >
            {zoom < 10 ? Number(zoom.toFixed(1)) : Math.round(zoom)}×
          </button>
          <button
            aria-label="Zoom in"
            disabled={zoom >= maxZoom(duration)}
            onClick={() => zoomTo(zoom * 2)}
          >
            <Plus size={15} />
          </button>
        </div>
      </div>
      <div className="roll-body">
        <div className="roll-names">
          <span className="flags-name">{questions.length ? 'Questions' : ''}</span>
          <span className="audio-name">Audio</span>
          <span className="risk-name">
            Lie risk
            <small className="number">100</small>
            <small className="number">0</small>
          </span>
          {lanes.map((g) => {
            const count = totals.get(g) ?? 0
            return (
              <button
                key={g}
                aria-pressed={parent === g}
                disabled={!count && parent !== g}
                title={parent === g ? 'Show every tell' : 'Show only ' + g}
                onClick={() => choose(parent === g ? 'All tells' : g)}
              >
                <i style={{ background: groups[g].colour }} />
                {g}
                <span className="number">{count}</span>
              </button>
            )
          })}
        </div>
        <div
          ref={paper}
          className="roll-paper"
          onScroll={(e) => setScroll(e.currentTarget.scrollLeft)}
          onTouchMove={() => (following.current = false)}
        >
          <div className="roll-sheet" style={{ width: zoom > 1 ? full : '100%' }}>
            <canvas ref={canvas} className="roll-ink" style={{ width }} />
            <div
              className="roll-surface"
              onPointerDown={(e) => {
                if (e.button) return
                e.currentTarget.setPointerCapture(e.pointerId)
                seek(place(e))
              }}
              onPointerMove={(e) => {
                setOver(place(e))
                if (e.currentTarget.hasPointerCapture(e.pointerId)) seek(place(e))
              }}
              onPointerLeave={() => setOver(null)}
            >
              {labels.map((t) => (
                <i key={t} className="roll-line" style={{ left: percent(t, duration) }} />
              ))}
              {baseline && (
                <i
                  className="roll-base"
                  style={{
                    left: percent(baseline.start, duration),
                    width: percent(baseline.end - baseline.start, duration),
                  }}
                />
              )}
              {band && (
                <i
                  className="roll-band"
                  style={{
                    left: percent(band.start, duration),
                    width: percent(band.end - band.start, duration),
                  }}
                />
              )}
              <Flags items={questions} duration={duration} roomy={roomy} ask={ask} show={show} />
              <div className="roll-audio">
                <i className="played" style={{ width: at }} />
                <i className="ahead" style={{ left: at }} />
                {focus?.ranges.map(([a, b]) => (
                  <i
                    key={a}
                    className="focused"
                    style={{
                      left: percent(frames[a][0], duration),
                      width: percent((frames[b]?.[0] ?? duration) - frames[a][0], duration),
                    }}
                  />
                ))}
              </div>
              <div className="roll-risk">
                {top.map((i, n) => (
                  <button
                    key={i}
                    tabIndex={-1}
                    className="roll-pin"
                    style={{
                      left: percent(frames[i][0], duration),
                      bottom: 'calc((var(--risk) - 10px) * ' + levels[n] / 100 + ' + 2px)',
                      color: riskColour(risk.scores[i]),
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => jump(frames[i][0] + 0.0001)}
                    onPointerEnter={() =>
                      show({
                        at: frames[i][0],
                        time: frames[i][0],
                        title: 'Lie risk ' + risk.scores[i],
                        note: momentName(risk, i),
                        colour: riskColour(risk.scores[i]),
                      })
                    }
                    onPointerLeave={() => show(null)}
                  >
                    {n + 1}
                  </button>
                ))}
              </div>
              <div className="roll-lanes" data-filter={parent !== 'All tells' || undefined}>
                {lanes.map((g) => (
                  <div key={g} className={parent === 'All tells' || parent === g ? '' : 'dim'}>
                    <Lane
                      group={g}
                      tells={parent === g ? filterTells(byGroup.get(g)!, filter) : byGroup.get(g)!}
                      active={active?.group === g ? active : undefined}
                      lines={transcript}
                      {...{ duration, pick, show }}
                    />
                  </div>
                ))}
              </div>
              <div className="roll-ruler number">
                {labels.map((t) => (
                  <span key={t} style={{ left: percent(t, duration) }}>
                    {timecode(t)}
                  </span>
                ))}
              </div>
              <i className="roll-pen" style={{ left: at }} />
              {bubble && !tip && (
                <i className="roll-cursor" style={{ left: percent(bubble.at, duration) }} />
              )}
            </div>
          </div>
        </div>
        {bubble && (
          <div
            className={tip ? 'roll-tip wide' : 'roll-tip'}
            style={
              {
                '--x': Math.max(0, Math.min(width, bubble.at * second - scroll)) + 'px',
              } as React.CSSProperties
            }
          >
            {tip && <strong style={{ color: tip.colour }}>{tip.title}</strong>}
            <span className="number">{timecode(bubble.time, true)}</span>
            {tip?.note && <p>{tip.note}</p>}
          </div>
        )}
        <input
          className="roll-seek"
          type="range"
          aria-label="Seek video"
          value={time}
          min={0}
          max={duration}
          step="any"
          aria-valuetext={timecode(time, true)}
          onChange={(e) => seek(Number(e.target.value))}
        />
      </div>
      {zoom > 1 && (
        <div
          className="roll-map"
          aria-hidden="true"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            following.current = false
            paper.current!.scrollLeft = (place(e) / duration) * full - width / 2
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId))
              paper.current!.scrollLeft = (place(e) / duration) * full - width / 2
          }}
        >
          {top.map((i) => (
            <i
              key={i}
              style={{ left: percent(frames[i][0], duration), background: riskColour(risk.scores[i]) }}
            />
          ))}
          <i style={{ left: at, background: 'var(--accent)' }} />
          <b style={{ left: (100 * scroll) / full + '%', width: 100 / zoom + '%' }} />
        </div>
      )}
    </section>
  )
}
