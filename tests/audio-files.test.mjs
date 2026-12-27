import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isAudioFile, recordedAudioFile } from '../src/audioFiles.ts'

test('accepts nonempty audio by MIME or recognized filename without rejecting older uploads', () => {
  assert.equal(isAudioFile(new File(['data'], 'voice', { type: 'audio/webm' })), true)
  assert.equal(isAudioFile(new File(['data'], 'VOICE.M4A', { type: 'application/octet-stream' })), true)
  for (const extension of ['aac', 'flac', 'mp3', 'oga', 'ogg', 'opus', 'wav', 'webm']) {
    assert.equal(isAudioFile(new File(['data'], `voice.${extension}`)), true, extension)
  }
  assert.equal(isAudioFile(new File([], 'voice.wav', { type: 'audio/wav' })), false)
  assert.equal(isAudioFile(new File(['data'], 'notes.txt', { type: 'text/plain' })), false)
})

test('creates a recorder draft with ordered chunks, original number, codecs and portable extension', async () => {
  const file = recordedAudioFile([new Blob([new Uint8Array([1, 2])]), new Blob([new Uint8Array([3, 4])])], 'audio/mp4;codecs=mp4a.40.2', '0007')
  assert.equal(file.name, 'セリフ0007-録音.m4a')
  assert.equal(file.type, 'audio/mp4;codecs=mp4a.40.2')
  assert.deepEqual([...new Uint8Array(await file.arrayBuffer())], [1, 2, 3, 4])
  assert.equal(isAudioFile(file), true)
})

test('falls back to the captured MIME type when the recorder omits it', () => {
  const file = recordedAudioFile([new Blob(['data'], { type: 'audio/webm;codecs=opus' })], '', '12345')
  assert.equal(file.name, 'セリフ12345-録音.webm')
  assert.equal(file.type, 'audio/webm;codecs=opus')
  assert.equal(recordedAudioFile([], '', '1').size, 0)
})
