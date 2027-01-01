import assert from 'node:assert/strict'
import { test } from 'node:test'
import { normalizeScript } from '../src/library.ts'

test('migrates saved section totals into a baseline without inventing history', () => {
  const stored = { formatVersion: 2, id: 'book', title: '台本', createdAt: 10, sections: [
    { id: 'part', title: '一', entries: [], practiceCount: 4, lastPracticedAt: 123, memorized: true },
  ] }

  const script = normalizeScript(stored)
  assert.deepEqual(script.sections[0].practiceHistory, [])
  assert.deepEqual(script.sections[0].practiceBaseline, { practiceCount: 4, lastPracticedAt: 123 })
  assert.equal(script.sections[0].practiceCount, 4)
  assert.equal(script.sections[0].memorized, true)
  assert.equal(stored.sections[0].practiceHistory, undefined)
})

test('keeps existing baseline and history when normalizing a stored script', () => {
  const history = [{ id: 'record', recordedAt: 200, scriptId: 'book', sectionId: 'part' }]
  const stored = { formatVersion: 2, id: 'book', title: '台本', createdAt: 10, sections: [
    { id: 'part', title: '一', entries: [], practiceCount: 5, lastPracticedAt: 200, memorized: false,
      practiceHistory: history, practiceBaseline: { practiceCount: 4, lastPracticedAt: 123 } },
  ] }
  assert.deepEqual(normalizeScript(stored).sections[0].practiceHistory, history)
  assert.deepEqual(normalizeScript(stored).sections[0].practiceBaseline, { practiceCount: 4, lastPracticedAt: 123 })
})
