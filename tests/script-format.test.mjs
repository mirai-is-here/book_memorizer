import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseScriptMarkdown, writeScriptMarkdown } from '../src/scriptMarkdown.ts'

const draft = `---
format: book-memorizer/v1
title: 開演前の手紙
characters:
  - id: mio
    name: 澪
    description: 手紙を用意する。
  - id: wataru
    name: 航
---

## 開演前
> 舞台設定：開演直前の舞台袖。
> 照明はまだ暗い。

（澪が箱を開ける）
[007] @mio：上手から入ります。
  合図を聞いたら進みます。
> 読み：かみてから はいります。
> あいずを きいたら すすみます。

## 幕が上がる
[002] @wataru：手紙を持ってきたよ。
[003] ：失礼します。
`

test('preserves names, references, section settings, numbering and multiline readings on round trip', () => {
  const value = parseScriptMarkdown('\uFEFF' + draft.replaceAll('\n', '\r\n'))
  const [opening, curtain] = value.sections
  assert.equal(value.characters[0].name, '澪')
  assert.equal(opening.setting, '開演直前の舞台袖。\n照明はまだ暗い。')
  assert.deepEqual(opening.entries[1], {
    kind: 'dialogue', number: '007', speakerId: 'mio',
    text: '上手から入ります。\n合図を聞いたら進みます。',
    reading: 'かみてから はいります。\nあいずを きいたら すすみます。',
  })
  assert.equal(curtain.entries[0].number, '002')
  assert.equal(curtain.entries[1].speakerId, undefined)
  assert.deepEqual(parseScriptMarkdown(writeScriptMarkdown(value)), value)
})

test('reports invalid references, ambiguous numbers and malformed metadata', () => {
  assert.throws(() => parseScriptMarkdown(draft.replace('@mio', '@unknown')), /話者 ID「unknown」/)
  assert.throws(() => parseScriptMarkdown(draft.replace('[002]', '[7]')), /セリフ番号「7」が重複/)
  assert.throws(() => parseScriptMarkdown(draft.replace('id: wataru', 'id: mio')), /登場人物 ID「mio」が重複/)
  assert.throws(() => parseScriptMarkdown(draft.replace('book-memorizer/v1', 'book-memorizer/v2')), /format/)
  assert.throws(() => parseScriptMarkdown(draft.replace('（澪が箱を開ける）', '舞台転換')), /行目/)
})

test('exports old pasted scripts with generated numbers and character IDs, omitting saved learning data', () => {
  const file = writeScriptMarkdown({
    title: '旧台本',
    setting: '台本全体のメモ',
    sections: [{
      title: 'セクション 1',
      practiceCount: 42,
      memorized: true,
      entries: [
        { kind: 'dialogue', speaker: '澪', text: 'おはよう。' },
        { kind: 'dialogue', speaker: '澪', text: 'こんにちは。\n元気ですか。' },
      ],
    }],
  })
  assert.doesNotMatch(file, /42|practiceCount|memorized/)
  const restored = parseScriptMarkdown(file)
  assert.deepEqual(restored.characters, [{ id: 'role-1', name: '澪', description: undefined }])
  assert.equal(restored.setting, '台本全体のメモ')
  assert.deepEqual(restored.sections[0].entries.map(({ number, speakerId }) => [number, speakerId]),
    [['001', 'role-1'], ['002', 'role-1']])
  assert.equal(restored.sections[0].entries[1].text, 'こんにちは。\n元気ですか。')
})
