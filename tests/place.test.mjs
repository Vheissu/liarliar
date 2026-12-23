import test from 'node:test'
import assert from 'node:assert/strict'
import { addressFor, requestedJob, savedTime, saveTime } from '../src/place.ts'

const jobs = [
  { id: 'new', state: 'working', videoId: '' },
  { id: 'upload', state: 'ready', videoId: '' },
  { id: 'talk', state: 'ready', videoId: 'oXqDllZfe5g' },
]

test('reload returns to the open analysis, with video links and deleted jobs as fallbacks', () => {
  assert.equal(requestedJob('?a=talk', jobs), 'talk')
  assert.equal(requestedJob('?a=sample', jobs), 'sample')
  assert.equal(requestedJob('?v=oXqDllZfe5g', jobs), 'talk')
  // An empty video ID must not match a local upload by accident.
  assert.equal(requestedJob('?v=', jobs.slice().reverse()), 'talk')
  assert.equal(requestedJob('?a=deleted', jobs), 'upload')
  assert.equal(requestedJob('?a=new', jobs), 'upload')
  assert.equal(requestedJob('', []), undefined)
})

test('a video link keeps its focus, and opening another analysis drops it', () => {
  const link = 'http://127.0.0.1:8765/?v=oXqDllZfe5g&focus=01%3A55'
  const open = addressFor(link, 'talk')
  assert.equal(open, link + '&a=talk')
  assert.equal(addressFor(open, 'talk'), open)
  assert.equal(addressFor(open, 'upload'), 'http://127.0.0.1:8765/?a=upload')
})

test('the playhead survives a reload unless the video had finished', () => {
  const store = new Map()
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }
  assert.equal(savedTime('talk', 60), null)
  saveTime('talk', 12.34567)
  assert.equal(savedTime('talk', 60), 12.346)
  saveTime('talk', 59.5)
  assert.equal(savedTime('talk', 60), null)
  delete globalThis.localStorage
  assert.equal(savedTime('talk', 60), null)
})
