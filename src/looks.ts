import type { Look } from './model'
import type { Tell } from './tells'

export const lookAt = (looks: Look[], tell: Pick<Tell, 'title' | 'at'>) =>
  looks.find((look) => look.at === tell.at && look.title === tell.title)

// Eyes, brows and mouths need a close-up to judge.
export const onFace = (tell: Pick<Tell, 'group' | 'kind'>) =>
  tell.group === 'Eyes' || ['brow', 'furrow', 'smile', 'lips'].includes(tell.kind)

// Astra sometimes leaves off the full stop.
export const sentence = (text: string) => text.trim().replace(/[.\s]*$/, '.')

export const verdicts = {
  Clear: 'Clearly visible',
  Partly: 'Partly visible',
  'Not visible': 'Not visible',
} as const
