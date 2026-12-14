import { memo } from 'react'
import { ChevronRight, Info, Play } from 'lucide-react'
import { Dialog } from './Dialogs'
import { type Behaviour, type Cluster, type Reading, excerpt } from './behaviour'
import { formatValue, metrics, timecode, tracks, type Report } from './model'

function Bars({ reading }: { reading: Reading | null }) {
  return (
    <span className="shift-bars" aria-hidden="true">
      {metrics.map((metric) => {
        const signal = reading?.signals.find((s) => s.metric === metric)
        return (
          <i
            key={metric}
            style={{ background: signal?.shifted ? tracks[metric].colour : signal ? '#687679' : '#364347' }}
          />
        )
      })}
    </span>
  )
}

export function ShiftMeter({ reading, explain }: { reading: Reading | null; explain: () => void }) {
  return (
    <button
      className="shift-meter"
      onClick={explain}
      aria-label="Signal shifts"
      title="Compare signals with the recent baseline"
    >
      <span className="gauge-label">
        Signal shifts <Info size={12} />
      </span>
      <span className="shift-value">
        <strong>{reading?.count ?? '–'}</strong>
        <Bars reading={reading} />
      </span>
    </button>
  )
}

export function ShiftDialog({
  reading,
  behaviour,
  close,
  focusedOut,
}: {
  reading: Reading | null
  behaviour: Behaviour
  close: () => void
  focusedOut: boolean
}) {
  const count = reading?.count
  return (
    <Dialog title="Signal shifts" close={close}>
      {count == null || !reading ? (
        <p>
          {focusedOut
            ? 'The selected person is outside this frame.'
            : !reading
              ? 'There’s no continuous track with enough data at this point.'
              : 'Building a baseline. This needs at least four seconds of continuous tracking and two readable signals.'}
        </p>
      ) : (
        <>
          <p>
            {count} of {reading.signals.length} available signals moved outside their usual range in the
            past two seconds.
          </p>
          <p className="basis">
            {reading.speaker ? 'Speaker ' + reading.speaker : 'Visual track'} · Baseline from{' '}
            {timecode(reading.since, true)} to {timecode(reading.time - 2, true)}
          </p>
          <table className="baseline">
            <thead>
              <tr>
                <th>Signal</th>
                <th>Baseline</th>
                <th>Range</th>
                <th>Observed</th>
              </tr>
            </thead>
            <tbody>
              {metrics.map((metric) => {
                const s = reading.signals.find((row) => row.metric === metric)
                const spec = tracks[metric]
                const value = (v: number) => formatValue(metric, v)
                return (
                  <tr key={metric}>
                    <th>
                      <spec.icon size={16} color={spec.colour} /> {spec.title} <small>({spec.unit})</small>
                    </th>
                    {s ? (
                      <>
                        <td>{value(s.baseline)}</td>
                        <td>
                          {value(
                            Math.max(
                              metric === 'pitch' || metric === 'body' ? 0 : -Infinity,
                              s.baseline - s.limit,
                            ),
                          )}{' '}
                          to {value(s.baseline + s.limit)}
                        </td>
                        <td style={{ color: s.shifted ? spec.colour : undefined }}>
                          {s.shifted ? '● ' : ''}
                          {value(s.value)}
                        </td>
                      </>
                    ) : (
                      <td colSpan={3}>No reading</td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </>
      )}
      <p>
        A cluster starts when at least two signals shift for two consecutive samples within two seconds.
        Each signal counts once. The score describes changes in behaviour and can’t tell you whether someone
        lied.
      </p>
      {!behaviour.labelled && (
        <p>This recording has no speaker labels. Only movement within the same shot counts.</p>
      )}
    </Dialog>
  )
}

export const ClusterList = memo(function ClusterList({
  items,
  report,
  active,
  seek,
  inspect,
}: {
  items: Cluster[]
  report: Report
  active: Cluster | undefined
  seek: (time: number) => void
  inspect: (reading: Reading) => void
}) {
  if (!items.length) return <p className="quiet">No clusters match this selection.</p>
  return (
    <div className="cluster-list">
      {items.map((cluster) => {
        const { reading, peak } = cluster
        const shifted = reading.signals.filter((s) => s.shifted)
        return (
          <div className="cluster-row" key={peak} aria-current={cluster === active}>
            <button
              className="cluster-jump"
              onClick={() => seek(peak + 0.0001)}
              aria-label={'Jump to cluster at ' + timecode(peak, true)}
            >
              <span className="jump">
                <Play size={12} fill="currentColor" />
                {timecode(peak, true)}
              </span>
              <span className="summary">
                <Bars reading={reading} /> {reading.count} shifts
              </span>
              <span className="changed">
                {shifted.map((s) => {
                  const spec = tracks[s.metric]
                  return (
                    <span key={s.metric}>
                      <spec.icon size={16} color={spec.colour} />
                      {spec.title}
                    </span>
                  )
                })}
              </span>
              <span className="note">{excerpt(report.transcript, peak)}</span>
            </button>
            <button
              className="inspect"
              aria-label={'Show baseline at ' + timecode(peak, true)}
              onClick={() => inspect(reading)}
            >
              Details <ChevronRight size={15} />
            </button>
          </div>
        )
      })}
    </div>
  )
})
