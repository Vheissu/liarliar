import type { Frame } from './model'
import type { Tell } from './tells'

export type WindowSeconds = 0 | 2 | 4
export type Combination = {
  start: number
  at: number
  end: number
  overlap: number
  tells: Tell[]
  patterns: Pattern[]
}

// These are prompts for replay. Studies used different tasks and coding
// methods. Our timing windows are local to the player.
export const patterns = {
  furrow: {
    label: 'Brows first',
    note: 'Look for the brow furrow before a tilt, shake or downward glance. Marono and colleagues studied the order of these movements in recorded answers.',
    source: 'Marono et al.',
    url: 'https://doi.org/10.1007/s11896-017-9238-9',
  },
  shrug: {
    label: 'Shrug and expression',
    note: 'A shrug can involve a head tilt, a shake or raised brows. In Dutch conversations, people sometimes used the whole gesture to say something seemed obvious.',
    source: 'Jehoul et al.',
    url: 'https://doi.org/10.1515/lingvan-2016-0082',
  },
  smile: {
    label: 'Smile and brow flash',
    note: 'Clift and Rossi describe smiles and eyebrow flashes around shared jokes. Check who reacts first.',
    source: 'Clift & Rossi',
    url: 'https://doi.org/10.7146/si.v6i3.142897',
  },
  touch: {
    label: 'Hand moves towards face',
    note: 'Watch for stillness or pressed lips before the hand approaches the face. Navarro describes self-touch as a possible way to settle nerves. Check whether the hand actually makes contact.',
    source: 'Joe Navarro',
    url: 'https://www.psychologytoday.com/ca/blog/spycatcher/202108/why-we-touch-our-faces-so-much',
  },
  blinkHands: {
    label: 'Blink burst and quieter hands',
    note: 'A courtroom study tracked rapid eye closures and reduced hand movement separately. Here you can check how closely they line up.',
    source: 'Sen et al.',
    url: 'https://public.websites.umich.edu/zmohamed/PDFs/IEEETrans2022.pdf#page=3',
  },
  blinkHead: {
    label: 'Blink and head movement',
    note: 'People often time blinks to coincide with moving their heads. Replay the clip to see if the eyelids close as the head starts moving.',
    source: 'Blink timing study',
    url: 'https://pubmed.ncbi.nlm.nih.gov/42911860/',
  },
  nod: {
    label: 'Nod and long blink',
    note: 'Listeners sometimes pair a longer blink with a nod to show they’re following. Check who has the floor.',
    source: 'Hömke et al.',
    url: 'https://doi.org/10.1080/08351813.2017.1262143',
  },
  gaze: {
    label: 'Blink after a glance',
    note: 'In a visual task, blinks often came with a return to centre. Replay the end of this glance and watch the eyelids.',
    source: 'Fogarty & Stern',
    url: 'https://pubmed.ncbi.nlm.nih.gov/2584081/',
  },
  browPitch: {
    label: 'Brows and pitch rise',
    note: 'Readers produced higher pitches when they held their eyebrows up. Listen for a word the speaker is stressing.',
    source: 'Huron & Shanahan',
    url: 'https://pubmed.ncbi.nlm.nih.gov/23654399/',
  },
  beat: {
    label: 'Hand rhythm and pitch',
    note: 'Hand beats can line up with acoustic peaks in speech. Listen for the word that lands on the beat.',
    source: 'Gesture and speech',
    url: 'https://doi.org/10.1111/nyas.14532',
  },
  pause: {
    label: 'Gesture during a pause',
    note: 'People sometimes leave a gap in speech to let a gesture speak for them. Watch what the hand does before the voice resumes.',
    source: 'Nielsen',
    url: 'https://doi.org/10.1075/gest.20022.bec',
  },
}
type Pattern = keyof typeof patterns

// A return or a repeated blink can produce several labels from one action.
function family(t: Tell) {
  switch (t.kind) {
    case 'rebound':
    case 'burst':
    case 'closure':
      return 'eyelids'
    case 'gaze':
    case 'away':
    case 'steady':
      return 'gaze'
    case 'both':
    case 'shrug':
      return 'shoulders'
    case 'delay':
    case 'pause':
      return 'pause'
    default:
      return t.kind
  }
}

export const onset = (t: Tell) => t.gaze?.onset ?? t.start
export const finish = (t: Tell) => (family(t) === 'pause' ? t.at : t.end)

function pair(a: Tell, b: Tell): Pattern | undefined {
  const either = (x: string, y: string) => (a.kind === x && b.kind === y) || (a.kind === y && b.kind === x)
  const together = Math.min(finish(a), finish(b)) > Math.max(onset(a), onset(b))
  if (
    a.kind === 'furrow' &&
    a.at < b.at &&
    (['tilt', 'shake'].includes(b.kind) || b.gaze?.direction.startsWith('down'))
  )
    return 'furrow'
  if (['freeze', 'lips'].includes(a.kind) && b.kind === 'touch' && a.at < onset(b)) return 'touch'
  if (a.gaze?.returned && family(b) === 'eyelids' && onset(b) >= a.end && onset(b) - a.end <= 0.6)
    return 'gaze'
  if (either('smile', 'brow') && b.at - a.at <= 2) return 'smile'
  if (either('burst', 'quiet') && b.at - a.at <= 2) return 'blinkHands'
  if (!together) return
  if (
    [a, b].some((t) => family(t) === 'shoulders') &&
    [a, b].some((t) => ['tilt', 'shake', 'brow'].includes(t.kind))
  )
    return 'shrug'
  if (either('nod', 'closure')) return 'nod'
  if (
    [a, b].some((t) => family(t) === 'eyelids') &&
    [a, b].some((t) => ['tilt', 'nod', 'shake'].includes(t.kind))
  )
    return 'blinkHead'
  if (either('brow', 'pitch')) return 'browPitch'
  if (either('rhythm', 'pitch')) return 'beat'
  if (
    [a, b].some((t) => family(t) === 'pause') &&
    [a, b].some((t) => ['rhythm', 'shrug', 'both', 'touch'].includes(t.kind))
  )
    return 'pause'
}

function describe(items: Tell[]): Combination {
  const tells = [...items].sort((a, b) => a.at - b.at)
  const found = new Set<Pattern>()
  for (let i = 0; i < tells.length; i++)
    for (let j = i + 1; j < tells.length; j++) {
      const pattern = pair(tells[i], tells[j])
      if (pattern) found.add(pattern)
    }
  const starts = tells.map(onset),
    ends = tells.map(finish)
  const from = Math.max(...starts),
    to = Math.min(...ends)
  return {
    start: Math.min(...starts),
    end: Math.max(...ends),
    at: to > from ? (from + to) / 2 : tells[0].at,
    overlap: Math.max(0, to - from),
    tells,
    patterns: [...found],
  }
}

// Scan at actual event times, not fixed bins. Each marker is a maximal
// set within a bounded window, so A near B near C cannot chain indefinitely.
export function combinations(tells: Tell[], frames: Frame[], runs: Int32Array, seconds: WindowSeconds) {
  const sorted = [...tells].sort((a, b) => a.at - b.at)
  const shots = new Map<number, Tell[]>()
  let frame = 0
  for (const t of sorted) {
    while (frame + 1 < frames.length && frames[frame + 1][0] <= t.at + 0.00001) frame++
    const id = runs[frame]
    if (!id) continue
    if (!shots.has(id)) shots.set(id, [])
    shots.get(id)!.push(t)
  }
  const results: Combination[] = []
  for (const shot of shots.values()) {
    const candidates: Tell[][] = []
    if (!seconds) shot.sort((a, b) => onset(a) - onset(b))
    let active: Tell[] = []
    for (const t of shot) {
      active = active.filter((a) => (seconds ? t.at - a.at <= seconds : finish(a) > onset(t)))
      active.push(t)
      const unique = new Map<string, Tell>()
      for (const a of active) if (!unique.has(family(a))) unique.set(family(a), a)
      if (unique.size < 2) continue
      const items = [...unique.values()]
      const previous = candidates.at(-1)
      if (previous && items.every((item) => previous.includes(item))) continue
      if (previous?.every((item) => items.includes(item))) candidates.pop()
      candidates.push(items)
    }
    results.push(...candidates.map(describe))
  }
  return results.sort((a, b) => a.at - b.at)
}
