// Decide what a key press means for the player. A text field keeps every key.
// A control reached with Tab keeps Space so it can still be pressed, but one
// that was clicked hands the keyboard straight back to the video.
export type Holder = 'page' | 'control' | 'text'
export type Action =
  | { do: 'toggle' | 'mute' | 'captions' | 'overlays' | 'fullscreen' | 'help' }
  | { do: 'skip' | 'frame' | 'tell'; by: number }

export const shortcuts: { label: string; keys: string[] }[] = [
  { label: 'Play or pause', keys: ['Space', 'K'] },
  { label: 'Skip five seconds', keys: ['←', '→'] },
  { label: 'Skip one second', keys: ['Shift ←', 'Shift →'] },
  { label: 'Step one frame', keys: [',', '.'] },
  { label: 'Previous or next tell', keys: ['P', 'N'] },
  { label: 'Mute', keys: ['M'] },
  { label: 'Captions', keys: ['C'] },
  { label: 'Overlays', keys: ['O'] },
  { label: 'Full screen', keys: ['F'] },
  { label: 'Show these shortcuts', keys: ['?'] },
]

const letters: Record<string, Action> = {
  k: { do: 'toggle' },
  n: { do: 'tell', by: 1 },
  p: { do: 'tell', by: -1 },
  m: { do: 'mute' },
  c: { do: 'captions' },
  o: { do: 'overlays' },
  f: { do: 'fullscreen' },
  ',': { do: 'frame', by: -1 },
  '.': { do: 'frame', by: 1 },
  '?': { do: 'help' },
}

export function keyAction(key: string, shift: boolean, holder: Holder): Action | null {
  if (holder === 'text') return null
  if (key === ' ') return holder === 'control' ? null : { do: 'toggle' }
  if (key === 'ArrowLeft' || key === 'ArrowRight')
    return { do: 'skip', by: (key === 'ArrowLeft' ? -1 : 1) * (shift ? 1 : 5) }
  return letters[key.toLowerCase()] ?? null
}

// `clicked` is true when a pointer put the focus there.
export function holderOf(target: EventTarget | null, clicked: boolean): Holder {
  if (!(target instanceof HTMLElement)) return 'page'
  if (target instanceof HTMLInputElement) {
    if (target.type === 'range') return 'page'
    if (target.type !== 'checkbox' && target.type !== 'radio') return 'text'
  } else if (target instanceof HTMLTextAreaElement || target.isContentEditable) return 'text'
  else if (target instanceof HTMLSelectElement) return clicked ? 'page' : 'text'
  if (!target.closest('button, input, summary')) return 'page'
  return clicked ? 'page' : 'control'
}
