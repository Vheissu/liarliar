import test from 'node:test'
import assert from 'node:assert/strict'
import { reactions } from '../src/questions.ts'
import { askedQuestions, decks, readingSeconds, record, strength, strongest } from '../src/seat.ts'

const asked = [
  { start: 0.2, text: 'What’s your name?', control: true },
  { start: 10, text: 'Did you finish the milk?', control: false },
  { start: 24, text: 'Are you sure?', control: false },
]
const line = (start, text) => ({ start, end: start + 2, text })

test('each card runs until the next one, after time to read it', () => {
  const [name, milk, sure] = askedQuestions(
    asked,
    [line(1.5, 'Sam.'), line(13, 'No.'), line(16, 'Never.')],
    30,
  )
  assert.equal(name.next, 10)
  assert.equal(milk.next, 24)
  assert.equal(sure.next, 30)
  assert.ok(milk.end > 11 && milk.end < 12.5)
  assert.ok(readingSeconds(decks[0].prompts[0]) <= 4)
  assert.equal(name.reply.text, 'Sam.')
  assert.equal(milk.reply.text, 'No. Never.')
  assert.equal(milk.reply.end, 18)
  assert.equal(sure.reply, undefined)
})

test('a card asked just before the end stays inside the video', () => {
  const [, , last] = askedQuestions(asked, [], 24.5)
  assert.equal(last.end, 24.5)
  assert.equal(last.next, 24.5)
})

const frames = Array.from({ length: 750 }, (_, i) => {
  const f = Array(15).fill(null)
  f[0] = i / 25
  // Voice returns two seconds after the milk question has been read.
  f[1] = f[0] > 13.85 && f[0] < 20 ? 120 : null
  f[5] = 0
  return f
})
const risk = { runs: new Int32Array(750).fill(1), scores: new Int16Array(750) }
const tell = (kind, at) => ({ kind, at, group: 'Eyes' })

test('replies are timed from the voice, and only inside their own answer', () => {
  const [, milk, sure] = reactions(askedQuestions(asked, [], 30), [], frames, risk)
  assert.ok(Math.abs(milk.delay - (13.88 - milk.end)) < 0.05)
  assert.equal(sure.delay, undefined)
})

test('warm-up answers keep their own numbers and never get picked', () => {
  const tells = [tell('burst', 2), tell('blink', 3), tell('press', 3.5), tell('burst', 26)]
  const items = reactions(askedQuestions(asked, [], 30), tells, frames, risk)
  assert.deepEqual(
    items.map((r) => r.number),
    [1, 1, 2],
  )
  assert.equal(items[0].tells.length, 3)
  assert.equal(strongest(items).text, 'Are you sure?')
  assert.ok(strength(items[2]) > strength(items[1]))
})

test('no pick when nothing separates the answers', () => {
  const items = reactions(askedQuestions(asked, [], 30), [], frames, risk)
  assert.equal(strongest(items), null)
  assert.equal(strongest(items.slice(0, 2)), null)
})

test('the record sits beside what guessing would score', () => {
  const { played, right, chance } = record([
    { id: 'a', lies: [2], right: true, chance: 1 / 3 },
    { id: 'b', lies: [1, 2], right: false, chance: 0.5 },
    { id: 'c', lies: [], right: false, chance: 0 },
  ])
  assert.deepEqual([played, right], [3, 1])
  assert.ok(Math.abs(chance - 5 / 6) < 1e-9)
})
