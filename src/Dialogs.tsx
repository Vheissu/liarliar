import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { shortcuts } from './keys'

export function Dialog({
  title,
  close,
  closed,
  children,
  className,
}: {
  title: string
  close: () => void
  // Browsers shut a dialog for good on a second Escape.
  closed?: () => void
  className?: string
  children: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      className={className}
      ref={dialog}
      aria-labelledby="dialog-title"
      onCancel={(e) => {
        // The owner decides. It may want to ask before throwing work away.
        e.preventDefault()
        close()
      }}
      onClose={closed ?? close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="shell">
        <div className="dialog-head">
          <h2 id="dialog-title">{title}</h2>
          <button aria-label="Close" onClick={close}>
            <X size={21} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function ShortcutList() {
  return (
    <dl className="shortcuts">
      {shortcuts.map(({ label, keys }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>
            {keys.map((key) => (
              <kbd key={key}>{key}</kbd>
            ))}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export function ShortcutsDialog({ close }: { close: () => void }) {
  return (
    <Dialog title="Keyboard shortcuts" close={close}>
      <ShortcutList />
    </Dialog>
  )
}
