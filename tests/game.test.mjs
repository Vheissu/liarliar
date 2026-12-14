import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deal, gameClips, moves, replayZoom, tally } from '../src/game.ts'

const frames = Array.from({ length: 1201 }, (_, i) => [i / 20])
const runs = new Int32Array(frames.length).fill(1)
const tell = (kind, at) => ({ kind, at, start: at - 0.25, end: at + 0.25 })
const clips = (...kinds) =>
  gameClips(
    kinds.map((kind, i) => tell(kind, 3 + i * 5)),
    frames,
    runs,
  )
const rand = () => 0.37

test('rounds stay in the selected face track with visible context either side', () => {
  const mask = new Int32Array(frames.length).fill(1, 40, 100).fill(2, 100, 160)
  const pool = gameClips(
    [tell('lips', 1), tell('shrug', 4), tell('nod', 6), tell('burst', 10)],
    frames,
    mask,
  )
  assert.deepEqual(
    pool.map((c) => c.answer),
    ['shrug', 'nod'],
  )
  assert.ok(pool[0].start >= 2 && pool[0].end < 5)
  assert.ok(pool[1].start >= 5 && pool[1].end < 8)
  assert.deepEqual(gameClips([tell('closure', 5)], frames, mask), [])
  assert.deepEqual(gameClips([tell('nod', 3)], [], new Int32Array()), [])
})

test('no competing move or repeated footage appears in the blind clip', () => {
  const list = [tell('burst', 2), tell('gaze', 3.1), tell('nod', 8), tell('shake', 8.1)]
  const pool = gameClips(list, frames, runs)
  assert.deepEqual(
    pool.map((c) => c.answer),
    ['burst', 'gaze'],
  )
  assert.ok(pool[0].end <= pool[1].start)
  assert.deepEqual(
    gameClips([{ ...tell('away', 1), end: 10 }, tell('lips', 4), tell('shrug', 6)], frames, runs),
    [],
  )
  assert.deepEqual(clips('pause', 'pitch', 'delay', 'quiet', 'steady', 'unknown'), [])
})

test('deals up to five different moves with three distinct choices, one correct', () => {
  const pool = clips('burst', 'burst', 'closure', 'away', 'touch', 'shrug', 'nod', 'shake')
  const rounds = deal(pool, rand)
  assert.equal(rounds.length, 5)
  assert.equal(new Set(rounds.map((r) => r.answer)).size, 5)
  for (const { answer, choices } of rounds) {
    assert.equal(new Set(choices).size, 3)
    assert.equal(choices.length, 3)
    assert.ok(choices.includes(answer))
    assert.ok(choices.every((choice) => Object.hasOwn(moves, choice)))
  }
  assert.equal(deal(clips('burst', 'burst'), rand).length, 2)
  assert.deepEqual(deal([]), [])
  assert.equal(clips('away')[0].answer, 'gaze')
})
test('a miss breaks the current streak while keeping the longest run', () => {
  const rounds = ['nod', 'gaze', 'shrug', 'closure'].map((answer) => ({ answer }))
  assert.deepEqual(tally(rounds, []), { points: 0, streak: 0, longest: 0 })
  assert.deepEqual(tally(rounds, ['nod', 'gaze', 'lips', 'closure']), { points: 3, streak: 1, longest: 2 })
})

test('the replay crop fits the movement across frames, including letterboxed video', () => {
  const points = [61, 291, 0, 17]
  const xy = new Uint16Array([
    2000, 3200, 2800, 3200, 2400, 3000, 2400, 3400, 5200, 3200, 6000, 3200, 5600, 3000, 5600, 3400,
  ])
  for (const [video, view] of [
    [16 / 9, 16 / 9],
    [9 / 16, 16 / 9],
    [16 / 9, 2.2],
  ]) {
    const crop = replayZoom('lips', xy, points, 0, 1, video, view)
    assert.ok(crop.scale > 1 && crop.scale <= 3.2)
    for (const x of [0.2, 0.6]) {
      const displayed = crop.scale * (0.5 + (x - 0.5) * Math.min(1, video / view)) + crop.x
      assert.ok(displayed > 0 && displayed < 1)
    }
  }
  for (const kind of ['shrug', 'touch', 'rhythm', 'gaze'])
    assert.equal(replayZoom(kind, xy, points, 0, 1, 1, 1), null)
  assert.equal(replayZoom('lips', new Uint16Array(16), points, 0, 1, 1, 1), null)
})
