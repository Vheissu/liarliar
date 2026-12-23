import test from 'node:test'
import assert from 'node:assert/strict'
import { caseFile, esc, exhibits } from '../src/caseFile.ts'

const frames = Array.from({ length: 1500 }, (_, i) => [i / 25])
const tell = (kind, group, title, at, extra = {}) => ({
  kind,
  group,
  title,
  detail: title + ' detail',
  start: at - 0.3,
  at,
  end: at + 0.3,
  ...extra,
})
const tells = [
  tell('burst', 'Eyes', 'Blink burst', 10),
  tell('shrug', 'Body', 'One-sided shrug', 10.8),
  tell('honesty', 'Words', 'Honesty claim', 40, { phrase: 'to be honest' }),
]
const driver = (...items) => ({ at: items[0].at, tells: items, patterns: [], bonuses: {}, total: 0 })
function made(peaks, extra = {}) {
  const drivers = Array(frames.length)
  const scores = new Int16Array(frames.length)
  for (const [index, score, ...items] of peaks) {
    drivers[index] = driver(...items)
    scores[index] = score
  }
  return caseFile({
    report: {
      id: 'x',
      title: 'Interview <script>alert(1)</script>',
      channel: 'A & B "News"',
      videoId: 'oXqDllZfe5g',
      duration: 60,
      transcript: [
        { start: 9, end: 12, text: 'and I <b>never</b> saw it,' },
        { start: 39, end: 42, text: 'Well, to be honest, I don’t know.' },
      ],
    },
    frames,
    risk: {
      runs: new Int32Array(frames.length).fill(1),
      scores,
      drivers,
      peaks: peaks.map(([index]) => index),
      seconds: 2,
    },
    tells,
    questions: [],
    changes: () => [],
    baseline: null,
    focused: false,
    clashes: [],
    looks: [],
    stills: new Map(),
    fonts: { text: 'data:font/woff2;base64,AA', numeric: 'data:font/woff2;base64,BB' },
    made: new Date('2026-12-23T02:00:00Z'),
    ...extra,
  })
}

test('everything from the recording is escaped', () => {
  assert.equal(esc(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;')
  const page = made([[250, 58, tells[0], tells[1]]], {
    clashes: [
      {
        kind: 'Tension',
        hook: '<img src=x onerror=alert(1)>',
        explanation: '<i>why</i>',
        earlier: { start: 1, text: '<s>a</s>' },
        later: { start: 5, text: '<u>b</u>' },
      },
    ],
  })
  assert.ok(!/<script|<img|<s>|<u>|<i>why/.test(page))
  assert.ok(page.includes('Interview &lt;script&gt;'))
  assert.ok(page.includes('A &amp; B &quot;News&quot;'))
  assert.ok(page.includes('…and I &lt;b&gt;never&lt;/b&gt; saw it…'))
})

test('the page never loads anything from elsewhere', () => {
  const page = made([[250, 58, tells[0], tells[1]]])
  assert.ok(!/(?:src|url\()\s*=?\s*["']?https?:/.test(page))
  assert.ok(page.includes('https://youtu.be/oXqDllZfe5g?t=9'))
})

test('the lead matches what was found', () => {
  assert.match(
    made([[250, 58, tells[0], tells[1]]]),
    /One moment stands out in 60 seconds\. The busiest comes at 00:10, where two tells/,
  )
  assert.match(
    made([[1000, 12, tells[2]]]),
    /One moment stands out in 60 seconds\. It comes at 00:40 from a single tell\./,
  )
  assert.match(made([]), /Nothing scored in 60 seconds\./)
  assert.ok(!made([]).includes('<h2>Moments'))
})

test('the words that set off a tell are marked', () => {
  assert.match(made([[1000, 12, tells[2]]]), /Well, <mark>to be honest<\/mark>, I don’t know\./)
})

test('a quiet recording keeps one exhibit and a busy one keeps five', () => {
  const risk = (scores) => ({
    peaks: scores.map((_, i) => i),
    scores: Int16Array.from(scores),
    drivers: scores.map(() => driver(tells[0])),
  })
  assert.deepEqual(exhibits(risk([20, 12])), [0])
  assert.deepEqual(exhibits(risk([90, 80, 70, 60, 50, 40])), [0, 1, 2, 3, 4])
  assert.deepEqual(exhibits(risk([90, 40, 20])), [0, 1])
  assert.deepEqual(exhibits({ peaks: [0], scores: [8], drivers: [undefined] }), [])
})

test('a hot seat leads with the pick and what turned out to be true', () => {
  const real = (number, count) => ({
    number,
    start: number * 10,
    end: number * 10 + 2,
    text: 'Question ' + number,
    tells: tells.slice(0, count),
    changes: [],
    peak: 10,
    shifts: 0,
    visible: true,
  })
  const seat = {
    questions: [{ ...real(1, 2), control: true }, real(1, 0), real(2, 2)],
    report: {
      id: 'x',
      title: 'Hot seat with Sam',
      channel: 'Hot seat',
      videoId: '',
      duration: 60,
      transcript: [],
      questions: [{}],
    },
  }
  const page = made([[250, 58, tells[0], tells[1]]], seat)
  assert.match(page, /Liar Liar picked question 2\.<\/p>/)
  assert.ok(!page.includes('youtu.be'))
  assert.match(made([], { ...seat, guess: { lies: [2] } }), /picked question 2\. It was a lie\./)
  assert.match(made([], { ...seat, guess: { lies: [1] } }), /It was true, and the lie was question 1\./)
  assert.match(
    made([], { ...seat, guess: { lies: [1, 3] } }),
    /true, and the lies were questions 1 and 3\./,
  )
  assert.match(made([], { ...seat, guess: { lies: [] } }), /Every answer was true\./)
})

test('a second look sits with the tell it checked', () => {
  const look = {
    title: 'One-sided shrug',
    at: 10.8,
    visible: 'Not visible',
    seen: 'Both <b>shoulders</b> stay level',
    ordinary: 'An arm',
  }
  const page = made([[250, 80, ...tells.slice(0, 2)]], {
    looks: [look, { ...look, at: 12, seen: 'Another moment' }],
  })
  assert.match(
    page,
    /One-sided shrug detail<\/p><p>Second look: not visible\. Both &lt;b&gt;shoulders&lt;\/b&gt; stay level\.<\/p>/,
  )
  assert.equal(page.match(/Second look:/g).length, 1)
  assert.match(page, /Astra checked the frames for each second look/)
  assert.doesNotMatch(made([[250, 80, ...tells.slice(0, 2)]]), /second look/i)
})
