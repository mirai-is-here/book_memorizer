import assert from 'node:assert/strict'
import { test } from 'node:test'
import { scriptRecordingIds } from '../src/library.ts'

test('collects every attached recording key across sections, without using section IDs', () => {
  const value = { id: 'book', formatVersion: 2, sections: [
    { id: 'first-section', entries: [{ id: 'first-dialogue', kind: 'dialogue', text: '本文' }, { id: 'old-attachment', kind: 'stage-direction', text: '登場' }] },
    { id: 'second-section', entries: [{ id: 'second-dialogue', kind: 'dialogue', text: '本文' }, { id: 'first-dialogue', kind: 'dialogue', text: '本文' }] },
  ] }
  const before = structuredClone(value)
  assert.deepEqual(scriptRecordingIds(value), ['first-dialogue', 'old-attachment', 'second-dialogue'])
  assert.deepEqual(value, before)
})

test('keeps legacy recording keys when normalizing old flat scripts for deletion', () => {
  const value = { id: 'legacy-book', title: '旧台本', createdAt: 0, sections: [
    { id: 'old-dialogue', text: '本文', practiceCount: 2, lastPracticedAt: 1, memorized: true },
    { id: 'old-direction', kind: 'stage-direction', text: '登場' },
    { id: 'old-dialogue-2', kind: 'dialogue', text: '本文', practiceCount: 1, lastPracticedAt: null, memorized: false },
  ] }
  const before = structuredClone(value)
  assert.deepEqual(scriptRecordingIds(value), ['old-dialogue', 'old-direction', 'old-dialogue-2'])
  assert.deepEqual(value, before)
})

test('handles an empty script without guessing recording keys', () => {
  assert.deepEqual(scriptRecordingIds({ id: 'empty', formatVersion: 2, sections: [] }), [])
})
