import test from 'node:test'
import assert from 'node:assert/strict'
import { fieldNotes } from '../src/notes.ts'
import { tellFilters } from '../src/tells.ts'
import { wordKinds } from '../src/words.ts'

// The details panel looks up a note by kind, so a missing one would crash it.
test('every tell has a note and a source', () => {
  const kinds = new Set([
    ...wordKinds,
    ...Object.values(tellFilters).flatMap((group) => Object.values(group).flat()),
    ...['nod', 'shake', 'touch', 'freeze', 'quiet', 'rhythm', 'pitch', 'delay', 'pause'],
  ])
  for (const kind of kinds) {
    const { note, source } = fieldNotes[kind] ?? {}
    assert.ok(note?.length > 40, kind + ' needs a note')
    assert.match(source?.[1] ?? '', /^https:\/\//, kind + ' needs a source')
  }
  // Every word tell can be reached from the filter menu.
  assert.deepEqual(Object.values(tellFilters.Words).flat().sort(), [...wordKinds].sort())
})
