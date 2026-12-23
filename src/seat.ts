import type { Asked, Segment } from './model'
import type { Question, Reaction } from './questions'

// Question decks for the hot seat, and the maths behind its verdict.
export type Prompt = { text: string; control: boolean }
export type Deck = { name: string; note: string; prompts: string[] }

export const warmUp = [
  'What’s your name, and where do you live?',
  'What did you have for breakfast?',
  'Describe the room you’re sitting in.',
]

export const decks: Deck[] = [
  {
    name: 'Two truths and a lie',
    note: 'They make three statements. Liar Liar picks the one it thinks is the lie.',
    prompts: [
      'Your first statement, and the story behind it.',
      'Your second statement, and the story behind it.',
      'Your third statement, and the story behind it.',
    ],
  },
  {
    name: 'Confessions',
    note: 'For friends who can take it.',
    prompts: [
      'Have you ever read someone else’s messages?',
      'What’s the last lie you told?',
      'Have you ever pretended to like a present?',
      'Have you ever blamed someone else for something you did?',
    ],
  },
  {
    name: 'Housemates',
    note: 'Settle it properly.',
    prompts: [
      'Who finished the milk?',
      'When did you last clean the bathroom?',
      'Have you ever used my towel?',
      'Do you actually like my cooking?',
    ],
  },
  {
    name: 'Job interview',
    note: 'Practise the hard ones and see what your face does.',
    prompts: [
      'Why did you leave your last job?',
      'What’s your biggest weakness?',
      'Have you ever been late and lied about why?',
      'Is everything on your résumé true?',
    ],
  },
]

export const maxPrompts = 12

// People take in short text at roughly four words a second. The reaction
// window opens once they have had time to read the question.
export const readingSeconds = (text: string) =>
  Math.min(4, 0.6 + 0.25 * text.split(/\s+/).filter(Boolean).length)

export function askedQuestions(asked: Asked[], transcript: Segment[], duration: number): Question[] {
  return asked.map((q, i) => {
    const next = Math.min(asked[i + 1]?.start ?? duration, duration)
    const end = Math.min(q.start + readingSeconds(q.text), next)
    const lines = transcript.filter((s) => s.start >= q.start - 0.3 && s.start < next - 0.3)
    return {
      start: q.start,
      end,
      next,
      text: q.text,
      control: q.control,
      ...(lines.length
        ? {
            reply: {
              start: Math.max(end, lines[0].start),
              end: lines[lines.length - 1].end,
              text: lines.map((s) => s.text).join(' '),
            },
          }
        : {}),
    }
  })
}

// How far each answer strayed. A cluster of signs counts most, then the lie
// risk, then the number of measures that left the baseline.
export const strength = (r: Reaction) =>
  r.tells.length * 25 +
  Math.max(0, r.peak) +
  r.changes.filter((c) => c.notable).length * 12 +
  (r.shifts ?? 0) * 4

export function strongest(items: Reaction[]) {
  const real = items.filter((r) => !r.control)
  if (real.length < 2) return null
  const ranked = [...real].sort((a, b) => strength(b) - strength(a))
  // A tie is no answer.
  return strength(ranked[0]) > strength(ranked[1]) ? ranked[0] : null
}

// “the lie was question 2” or “the lies were questions 1, 2 and 4”.
export const whichLied = (lies: number[]) =>
  lies.length > 1
    ? 'the lies were questions ' + lies.slice(0, -1).join(', ') + ' and ' + lies.at(-1)
    : 'the lie was question ' + lies[0]

// `chance` is how often a random pick would have landed on a lie that round.
export type Guess = { id: string; lies: number[]; right: boolean; chance: number }

export function record(guesses: Guess[]) {
  return {
    played: guesses.length,
    right: guesses.filter((g) => g.right).length,
    chance: guesses.reduce((sum, g) => sum + g.chance, 0),
  }
}

const storage = 'liarliar.guesses'

export function savedGuesses(): Guess[] {
  try {
    const saved = JSON.parse(localStorage.getItem(storage) ?? '[]')
    if (Array.isArray(saved))
      return saved.filter((g) => typeof g?.id === 'string' && Array.isArray(g.lies) && g.chance >= 0)
  } catch {
    /* Storage is blocked or damaged. Start a new record. */
  }
  return []
}

// One result per recording. Null takes it back.
export function saveGuess(id: string, result: Omit<Guess, 'id'> | null) {
  const guesses = savedGuesses().filter((g) => g.id !== id)
  if (result) guesses.push({ id, ...result })
  try {
    localStorage.setItem(storage, JSON.stringify(guesses))
  } catch {
    /* The result still shows for this session. */
  }
  return guesses
}
