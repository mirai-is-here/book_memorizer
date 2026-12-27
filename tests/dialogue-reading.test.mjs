import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyDialogueReading } from '../src/library.ts'
import { parseScriptMarkdown, writeScriptMarkdown } from '../src/scriptMarkdown.ts'

function script() {
  return { title: '読み方の検証', sections: [
    { id: 'first', memorized: true, practiceCount: 3, entries: [
      { id: 'direction', kind: 'stage-direction', text: '登場する。' },
      { id: 'target', kind: 'dialogue', number: '001', text: '上手へ。' },
      { id: 'other', kind: 'dialogue', number: '002', text: '待ちます。', reading: 'まちます。' },
    ] },
    { id: 'second', entries: [{ id: 'next', kind: 'dialogue', number: '003', text: '出発。' }] },
  ] }
}

test('edits only the requested dialogue, preserving IDs, numbering, text and learning records', () => {
  const value = script()
  const before = structuredClone(value)
  assert.equal(applyDialogueReading(value, 'first', 'target', '  かみてへ。\nゆっくり。  '), true)
  const target = value.sections[0].entries[1]
  assert.equal(target.reading, 'かみてへ。\nゆっくり。')
  delete target.reading
  assert.deepEqual(value, before)
})

test('blank reading removes an override and invalid targets leave the script intact', () => {
  const value = script()
  assert.equal(applyDialogueReading(value, 'first', 'other', ' \n '), true)
  assert.equal(Object.hasOwn(value.sections[0].entries[2], 'reading'), false)
  const before = structuredClone(value)
  for (const [section, entry] of [['first', 'direction'], ['first', 'missing'], ['missing', 'target'], ['second', 'target']]) {
    assert.equal(applyDialogueReading(value, section, entry, '読み'), false)
    assert.deepEqual(value, before)
  }
})

test('edited readings round trip through Markdown and clearing omits the override', () => {
  const value = script()
  applyDialogueReading(value, 'first', 'target', 'かみてへ。\nつづき。')
  const exported = writeScriptMarkdown(value)
  const imported = parseScriptMarkdown(exported)
  assert.equal(imported.sections[0].entries[1].reading, 'かみてへ。\nつづき。')
  assert.equal(imported.sections[0].entries[1].number, '001')
  applyDialogueReading(value, 'first', 'target', '')
  assert.equal(parseScriptMarkdown(writeScriptMarkdown(value)).sections[0].entries[1].reading, undefined)
})
