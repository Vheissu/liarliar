import test from 'node:test'
import assert from 'node:assert/strict'
import { echoed, wordKinds, wordTells } from '../src/words.ts'

// Two seconds a line. A leading label such as "A:" sets the speaker.
const talk = (...lines) =>
  lines.map((line, i) => {
    const [, speaker, text] = /^(?:([A-Z]): )?(.*)$/.exec(line)
    return { start: i * 2, end: i * 2 + 2, text, ...(speaker ? { speaker } : {}) }
  })
const kinds = (...lines) => wordTells(talk(...lines)).map((t) => t.kind)

test('each rule finds its phrase', () => {
  assert.deepEqual(kinds('I swear on my mother’s life I paid him.'), ['oath'])
  assert.deepEqual(kinds('To be perfectly honest, it was late.'), ['honesty'])
  assert.deepEqual(kinds('Look, trust me.'), ['honesty'])
  assert.deepEqual(kinds('I’m not the kind of person who steals.'), ['character'])
  assert.deepEqual(kinds('I did not take the money.'), ['denial'])
  assert.deepEqual(kinds('I never met with that woman.'), ['distance'])
  assert.deepEqual(kinds('That’s a really good question.'), ['stall'])
  assert.deepEqual(kinds('Like I said, we closed at nine.'), ['referral'])
  assert.deepEqual(kinds('Not that I recall.'), ['memory'])
  assert.deepEqual(kinds('And that’s basically what happened.'), ['closer'])
  assert.deepEqual(kinds('We argued, and the next thing I knew she had left.'), ['bridge'])
  assert.deepEqual(kinds('I started to lock the door.'), ['started'])
})

test('ordinary uses of the same words stay out', () => {
  assert.deepEqual(kinds('She asked him to answer honestly.'), [])
  assert.deepEqual(kinds('They don’t trust me yet.'), [])
  assert.deepEqual(kinds('I do not know.'), [])
  assert.deepEqual(kinds('That person who called has gone.'), [])
  assert.deepEqual(kinds('After that, the market will recover.'), [])
  assert.deepEqual(kinds('That’s what happened.'), [])
})

test('a phrase survives a line break but never crosses speakers', () => {
  const [tell] = wordTells(talk('and to the best', 'of my knowledge it was shut.'))
  assert.equal(tell.kind, 'memory')
  assert.equal(tell.phrase, 'to the best of my knowledge')
  assert.ok(tell.at > 0.5 && tell.at < 2 && tell.end > 2, 'timed from its first letter')
  assert.equal(tell.segment, 0)
  assert.deepEqual(kinds('A: You told me to the best', 'B: of my knowledge nobody knows.'), [])
})

test('the interviewer’s questions are not the answer', () => {
  assert.deepEqual(kinds('A: Do you honestly think that?'), [])
  assert.deepEqual(kinds('A: What do you mean by that?'), [])
  // The same words can be a stall when they answer a question.
  assert.deepEqual(kinds('A: Where were you on Friday?', 'B: What do you mean?'), ['stall', 'counter'])
  assert.deepEqual(kinds('A: Did you take it?', 'B: Why would I do that?'), ['character', 'counter'])
})

test('repeating the question allows for swapped pronouns', () => {
  assert.equal(echoed('What did you do with the money?', 'What did I do with the money? Nothing.'), 7)
  assert.equal(echoed('What did you do with the money?', 'I gave it back.'), 0)
  // Four small words in a row prove nothing.
  assert.equal(echoed('What do you think of it?', 'What do you want to do?'), 0)
  assert.deepEqual(
    kinds('A: Where were you on Friday night?', 'B: Where was I on Friday night? At home.'),
    ['echo'],
  )
  assert.deepEqual(kinds('A: Is it safe?', 'B: It’s hard to know from here, right?'), [])
  // One label could be one person thinking out loud.
  assert.deepEqual(
    kinds('A: Where were we on Friday night?', 'A: Where were we on Friday night? Home.'),
    [],
  )
})

test('hedges only count when they bunch up', () => {
  const calm = Array(30).fill('We opened the shop and served people all day.')
  assert.deepEqual(kinds(...calm, 'I think it was probably Tuesday.'), [])
  const [tell] = wordTells(
    talk(...calm, 'I guess it was, you know, kind of late, maybe, I mean probably ten.'),
  )
  assert.equal(tell.kind, 'hedging')
  assert.ok(tell.at >= 60)
  // Someone who always talks like this gets a higher bar.
  assert.ok(kinds(...Array(30).fill('I guess it was, you know, kind of late.')).length < 1)
})

test('no transcript and no labels are fine', () => {
  assert.deepEqual(wordTells([]), [])
  assert.equal(new Set(wordKinds).size, wordKinds.length)
})
