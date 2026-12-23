import test from 'node:test'
import assert from 'node:assert/strict'
import { findQuestions, isCluster, rankReactions, reactions } from '../src/questions.ts'

const talk = (...lines) =>
  lines.map((line, i) => {
    const [, speaker, text] = /^(?:([A-Z]): )?(.*)$/.exec(line)
    return { start: i * 3, end: i * 3 + 2.5, text, ...(speaker ? { speaker } : {}) }
  })
const texts = (...lines) => findQuestions(talk(...lines)).map((q) => q.text)

test('a question needs a reply from someone else', () => {
  const [q] = findQuestions(
    talk('A: Welcome back.', 'A: Where were you on Friday?', 'B: At home.', 'B: All night.'),
  )
  assert.equal(q.text, 'Where were you on Friday?')
  assert.equal(q.start, 3)
  assert.ok(Math.abs(q.end - 5.5) < 0.15)
  assert.equal(q.reply.text, 'At home. All night.')
  // Carrying on after your own question is rhetorical.
  assert.deepEqual(texts('A: So what does that mean?', 'A: It means we wait.', 'B: Right.'), [])
  assert.deepEqual(texts('A: Is anyone there?'), [])
})

test('tags and one-word checks are not questions', () => {
  assert.deepEqual(texts('A: It was late, right?', 'B: Yes.'), [])
  assert.deepEqual(texts('A: Really?', 'B: Yes.'), [])
  // Someone can ask without an interrogative word.
  assert.deepEqual(texts('A: You signed the contract yourself?', 'B: I did.'), [
    'You signed the contract yourself?',
  ])
})

test('back-to-back questions count once, timed from the last', () => {
  const [q, ...rest] = findQuestions(talk('A: Did you see him?', 'A: And did you speak to him?', 'B: No.'))
  assert.equal(rest.length, 0)
  assert.equal(q.text, 'Did you see him? And did you speak to him?')
  assert.ok(q.end > 5.3)
})

test('unlabelled transcripts pair a question with the next line', () => {
  assert.equal(findQuestions(talk('Where were you on Friday?', 'At home.'))[0].reply.text, 'At home.')
})

const frames = Array.from({ length: 500 }, (_, i) => [i / 25])
const risk = { runs: new Int32Array(500).fill(1), scores: new Int16Array(500) }
const ask = { start: 1, end: 4, text: 'Q?', reply: { start: 5.5, end: 9, text: 'A.' } }
const tell = (kind, at, group = 'Eyes') => ({ kind, at, group })

test('only different signs inside the five-second window count', () => {
  const tells = [
    tell('burst', 3.5),
    tell('burst', 4.4),
    tell('burst', 6),
    tell('touch', 8.9, 'Face'),
    tell('nod', 5, 'In sync'),
    tell('shrug', 9.2, 'Body'),
  ]
  risk.scores.fill(0)
  risk.scores[150] = 44
  const [r] = reactions([ask], tells, frames, risk)
  assert.deepEqual(
    r.tells.map((t) => t.kind),
    ['burst', 'touch'],
  )
  assert.ok(isCluster(r))
  assert.equal(r.peak, 44)
  assert.equal(r.delay, 1.5)
  assert.ok(r.visible)
})

test('an absent face is reported, not scored as calm', () => {
  const away = { runs: new Int32Array(500), scores: new Int16Array(500).fill(-1) }
  const [r] = reactions([ask], [], frames, away)
  assert.equal(r.visible, false)
  assert.equal(r.peak, -1)
})

test('ranking prefers more signs, then a higher peak', () => {
  const base = { end: 0, peak: 10, tells: [] }
  const items = [
    { ...base, number: 1 },
    { ...base, number: 2, tells: [1, 2] },
    { ...base, number: 3, tells: [1], peak: 5 },
    { ...base, number: 4, tells: [1], peak: 50 },
  ]
  assert.deepEqual(
    rankReactions(items).map((r) => r.number),
    [2, 4, 3, 1],
  )
  assert.equal(items[0].number, 1, 'the original order survives')
})
