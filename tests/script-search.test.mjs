import assert from 'node:assert/strict'
import { test } from 'node:test'
import { findScriptMatches } from '../src/scriptSearch.ts'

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
