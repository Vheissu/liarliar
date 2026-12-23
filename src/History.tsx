import { useState } from 'react'
import { Clapperboard, Pencil, Trash2 } from 'lucide-react'
import { timecode, urlFor, type Job } from './model'
import './history.css'

function when(created: number) {
  const date = new Date(created * 1000)
  return date.toLocaleDateString('en-AU', {
    day: 'numeric',
    month: 'short',
    ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }),
  })
}

function Thumb({ id, ready, duration }: { id: string; ready: boolean; duration?: number }) {
  const [missing, setMissing] = useState(false)
  return (
    <span className="history-thumb">
      {ready && !missing ? (
        <img src={urlFor(id, 'poster.jpg')} alt="" loading="lazy" onError={() => setMissing(true)} />
      ) : (
        <Clapperboard size={20} />
      )}
      {duration != null && <span className="number">{timecode(duration)}</span>}
    </span>
  )
}

export function History({
  jobs,
  active,
  open,
  rename,
  remove,
}: {
  jobs: Job[]
  active: string
  open: (id: string) => void
  rename: (id: string, title: string) => Promise<void>
  remove: (id: string) => Promise<void>
}) {
  const [confirm, setConfirm] = useState('')
  const [naming, setNaming] = useState('')
  return (
    <div className="history">
      <ul>
        {jobs.map((item) => {
          const ready = item.state === 'ready'
          return (
            <li key={item.id} aria-current={item.id === active} className={item.state}>
              {naming === item.id ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    const title = String(new FormData(e.currentTarget).get('title')).trim()
                    setNaming('')
                    if (title && title !== item.title) void rename(item.id, title)
                  }}
                  onKeyDown={(e) => {
                    if (e.key !== 'Escape') return
                    // Leave the dialog open. Escape only gives up on the name.
                    e.preventDefault()
                    setNaming('')
                  }}
                >
                  <input
                    name="title"
                    aria-label="Name"
                    defaultValue={item.title}
                    maxLength={180}
                    autoFocus
                  />
                  <button type="button" onClick={() => setNaming('')}>
                    Cancel
                  </button>
                  <button type="submit" className="history-save">
                    Save
                  </button>
                </form>
              ) : (
                <button className="open-job" disabled={!ready} onClick={() => open(item.id)}>
                  <Thumb id={item.id} ready={ready} duration={item.duration} />
                  <span>
                    <strong>{item.title}</strong>
                    <span>{ready ? item.channel + ', ' + when(item.created) : item.stage}</span>
                  </span>
                </button>
              )}
              {confirm === item.id ? (
                <div className="history-confirm">
                  <button onClick={() => setConfirm('')}>Keep</button>
                  <button onClick={() => void remove(item.id)}>Delete</button>
                </div>
              ) : (
                naming !== item.id && (
                  <div className="history-actions">
                    {ready && (
                      <button
                        title="Rename"
                        aria-label={'Rename ' + item.title}
                        onClick={() => setNaming(item.id)}
                      >
                        <Pencil size={16} />
                      </button>
                    )}
                    <button
                      title="Delete"
                      aria-label={'Delete ' + item.title}
                      onClick={() => setConfirm(item.id)}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                )
              )}
            </li>
          )
        })}
        <li aria-current={active === 'sample'}>
          <button className="open-job" onClick={() => open('sample')}>
            <Thumb id="sample" ready duration={32.28} />
            <span>
              <strong>PRISM: The Snowden interview</strong>
              <span>Sample from Praxis Films / Laura Poitras</span>
            </span>
          </button>
        </li>
      </ul>
      <p>Deleting an analysis removes its local video, transcript, measurements and highlight edits.</p>
    </div>
  )
}
