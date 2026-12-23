import { useState } from 'react'
import { ChevronDown, Download } from 'lucide-react'

export type ExportItem = { label: string; kind: string; act: () => void; disabled?: boolean }

export function ExportMenu({ items, busy }: { items: ExportItem[]; busy: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <div
      className="popup-anchor"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setOpen(false)
      }}
    >
      <button
        className="export"
        aria-label="Export analysis"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-busy={busy}
        disabled={busy}
      >
        <Download size={16} />
        <span role="status">{busy ? 'Preparing…' : 'Export'}</span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <div className="popup">
          {items.map(({ label, kind, act, disabled }) => (
            <button
              key={label}
              disabled={disabled}
              onClick={() => {
                setOpen(false)
                act()
              }}
            >
              {label} <small>{kind}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
