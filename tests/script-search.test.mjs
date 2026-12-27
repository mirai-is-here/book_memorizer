import assert from 'node:assert/strict'
import { test } from 'node:test'
import { findScriptMatches } from '../src/scriptSearch.ts'
import { formatDialogueNumber } from '../src/scriptNumbers.ts'

const entries = [
  { kind: 'stage-direction', text: '窓辺に立つ。' },
  { kind: 'dialogue', text: '私は青い傘を持っている。' },
  { kind: 'dialogue', text: '青い傘なら、ここにある。' },
  { kind: 'stage-direction', text: '灯りが消える。' },
]

test('searches dialogue and stage directions in section order, independent of rendered rows', () => {
  assert.deepEqual(findScriptMatches(entries, '青い傘'), [1, 2])
  assert.deepEqual(findScriptMatches(entries, '灯り'), [3])
  assert.deepEqual(findScriptMatches(entries, '  '), [])
  assert.deepEqual(findScriptMatches(entries, '存在しない'), [])
})

test('normalizes case and Unicode before matching', () => {
  assert.deepEqual(findScriptMatches([{ kind: 'dialogue', text: 'Cafe\u0301へ行こう。' }], 'CAFÉ'), [0])
})

test('matches complete dialogue numbers without losing integer precision', () => {
  const numbered = [
    { id: 'stage', kind: 'stage-direction', text: '#1' },
    { id: 'one', kind: 'dialogue', number: '0001', text: '本文' },
    { id: 'ten', kind: 'dialogue', number: '10', text: '#1' },
    { id: 'huge', kind: 'dialogue', number: '9007199254740993', text: '本文' },
    { id: 'other', kind: 'dialogue', number: '9007199254740992', text: '本文' },
    { id: 'manual', kind: 'dialogue', text: '手入力の本文' },
  ]
  for (const query of ['#1', '#0001', ' #01 ']) {
    assert.deepEqual(findScriptMatches(numbered, query), [1])
  }
  assert.deepEqual(findScriptMatches(numbered, '#10'), [2])
  assert.deepEqual(findScriptMatches(numbered, '#09007199254740993'), [3])
  assert.deepEqual(findScriptMatches(numbered, '#2', new Map([['manual', '0002']])), [5])
  assert.deepEqual(findScriptMatches(numbered, '本文'), [1, 3, 4, 5])
  for (const query of ['#', '#0', '#0000', '#-1', '#1.0', '# 1', '#１', '#1x', '#1#', '#11']) {
    assert.deepEqual(findScriptMatches(numbered, query), [], query)
  }
})

test('pads display numbers to four digits while preserving longer representations', () => {
  for (const [source, expected] of [['1', '0001'], ['001', '0001'], ['1234', '1234'], ['00001', '00001'], ['12345', '12345']]) {
    assert.equal(formatDialogueNumber(source), expected)
  }
})
