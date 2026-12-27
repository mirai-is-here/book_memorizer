import { IconCheckbox, IconDeviceFloppy, IconEye, IconEyeOff, IconMicrophone, IconPlayerPlay, IconPlaylist, IconPlayerStop, IconSquare, IconTrash, IconUpload, IconX } from '@tabler/icons-react'
import { IconButton, IconHint } from './IconAction'
import { useCallback, useEffect, useRef, useState } from 'react'
import { deleteRecording, isDialogue, loadRecordings, saveRecording, updateSection, practiceDate, type Script, type Section } from './library'
import { useDialogueRecorder } from './useDialogueRecorder'

type Track = {
  dialogueId: string
  number: string
} & ({ kind: 'audio'; file: File } | { kind: 'speech'; text: string })

type Playback = {
  sectionId: string
  remaining: Track[]
} & ({ kind: 'audio'; url: string } | { kind: 'speech'; utterance: SpeechSynthesisUtterance })

function releaseSource(audio: HTMLAudioElement | null, current: Playback | null) {
  if (!current) return
  if (current.kind === 'speech') {
    current.utterance.onend = null
    current.utterance.onerror = null
    window.speechSynthesis.cancel()
    return
  }

  if (audio) {
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
  }
  URL.revokeObjectURL(current.url)
}

interface PracticeProps {
  script: Script
  section: Section
  onUpdate: (script: Script) => void
}

export function Practice({ script, section, onUpdate }: PracticeProps) {
  // Recording keys stay the same when a learning record is updated.
  const dialogues = script.sections.flatMap(({ entries }, sectionIndex) => entries.filter(isDialogue)
    .map((entry) => ({ entry, sectionIndex })))
  const [originalDialogues] = useState(() => dialogues.map(({ entry }) => entry))
  const [recordings, setRecordings] = useState<Map<string, File> | null>(null)
  const [saving, setSaving] = useState(false)
  const [hidden, setHidden] = useState(false)
  const [error, setError] = useState('')
  const [playingId, setPlayingId] = useState<string | null>(null)
  const [playbackStatus, setPlaybackStatus] = useState('')
  const player = useRef<HTMLAudioElement>(null)
  const playback = useRef<Playback | null>(null)
  const microphone = useDialogueRecorder(section.id, storeAudio, setError)
  const speechSupported = typeof window.speechSynthesis?.speak === 'function'
    && typeof SpeechSynthesisUtterance === 'function'

  useEffect(() => {
    let active = true
    const audio = player.current

    loadRecordings(originalDialogues).then((files) => {
      if (active) setRecordings(files)
    }).catch(() => {
      if (active) setError('登録済みの音声を読み込めませんでした。ページを開き直してください。')
    })

    return () => {
      active = false
      const previous = playback.current
      playback.current = null
      releaseSource(audio, previous)
    }
  }, [originalDialogues])

  const selectedIndex = script.sections.findIndex(({ id }) => id === section.id)
  const tracks = new Map<string, Track>()
  if (recordings) {
    for (const [index, { entry, sectionIndex }] of dialogues.entries()) {
      if (sectionIndex !== selectedIndex) continue
      const details = { dialogueId: entry.id, number: entry.number ?? String(index + 1) }
      const file = recordings.get(entry.id)
      if (file) {
        tracks.set(entry.id, { ...details, kind: 'audio', file })
      } else if (speechSupported) {
        tracks.set(entry.id, { ...details, kind: 'speech', text: entry.reading?.trim() || entry.text })
      }
    }
  }
  let dialogueNumber = dialogues.filter(({ sectionIndex }) => sectionIndex < selectedIndex).length
  const speakerNames = new Map(script.characters?.map(({ id, name }) => [id, name]))

  const stopPlayback = useCallback((message = '') => {
    const previous = playback.current
    playback.current = null
    releaseSource(player.current, previous)
    setPlayingId(null)
    setPlaybackStatus(message)
  }, [])

  useEffect(() => {
    if (playback.current && playback.current.sectionId !== section.id) {
      stopPlayback()
    }
  }, [section.id, stopPlayback])

  function playTracks([track, ...remaining]: Track[]) {
    const audio = player.current
    if (!audio || !track || microphone.capture) return

    stopPlayback()
    setPlayingId(track.dialogueId)
    if (track.kind === 'speech') {
      const utterance = new SpeechSynthesisUtterance(track.text)
      utterance.lang = 'ja-JP'
      const japanese = window.speechSynthesis.getVoices().filter(({ lang }) => /^ja(?:[-_]|$)/i.test(lang))
      utterance.voice = japanese.find(({ localService }) => localService) ?? japanese[0] ?? null
      const current: Playback = { kind: 'speech', utterance, sectionId: section.id, remaining }
      playback.current = current
      setPlaybackStatus(`セリフ ${track.number} を読み上げ中`)
      utterance.onend = () => { if (playback.current === current) nextTrack() }
      const speechFailed = () => {
        if (playback.current !== current) return
        setError(`セリフ ${track.number} を読み上げられませんでした。端末の日本語音声設定を確認するか、音声を登録してください。`)
        nextTrack()
      }
      utterance.onerror = speechFailed
      try {
        window.speechSynthesis.speak(utterance)
      } catch {
        queueMicrotask(speechFailed)
      }
      return
    }

    const url = URL.createObjectURL(track.file)
    const current: Playback = { kind: 'audio', url, sectionId: section.id, remaining }
    playback.current = current
    audio.src = url
    setPlaybackStatus(`セリフ ${track.number} を再生中`)
    void audio.play().catch(() => {
      if (playback.current === current) {
        stopPlayback()
        setError('音声を再生できませんでした。再生ボタンを押し直すか、対応する音声ファイルに差し替えてください。')
      }
    })
  }

  function startPlayback(queue: Track[]) {
    setError('')
    playTracks(queue)
  }

  function nextTrack() {
    const current = playback.current
    if (!current) return

    if (current.remaining.length) {
      playTracks(current.remaining)
    } else {
      stopPlayback('再生が終わりました。')
    }
  }

  async function storeAudio(dialogueId: string, file: File) {
    await saveRecording(dialogueId, file)
    if (playback.current) stopPlayback()
    setRecordings((files) => new Map(files).set(dialogueId, file))
  }

  async function upload(dialogueId: string, file: File) {
    if (!recordings || saving || microphone.capture) return
    if (file.size === 0 || (!file.type.startsWith('audio/') && !/\.(aac|flac|m4a|mp3|oga|ogg|opus|wav|webm)$/i.test(file.name))) {
      setError('再生する音声ファイルを選んでください。')
      return
    }

    setSaving(true)
    setError('')
    try {
      await storeAudio(dialogueId, file)
    } catch {
      setError('音声を保存できませんでした。ブラウザの空き容量を確認してください。')
    } finally {
      setSaving(false)
    }
  }

  async function removeAudio(dialogueId: string, number: string) {
    if (!recordings?.has(dialogueId) || saving || microphone.capture) return
    if (!window.confirm(`セリフ ${number} の登録音声を削除しますか？`)) return

    setSaving(true)
    setError('')
    try {
      await deleteRecording(dialogueId)
      setRecordings((files) => {
        const next = new Map(files)
        next.delete(dialogueId)
        return next
      })
      stopPlayback('登録音声を削除しました。')
    } catch {
      setError('登録音声を削除できませんでした。もう一度お試しください。')
    } finally {
      setSaving(false)
    }
  }

  async function record(sectionId: string, action: 'practice' | 'toggle-memorized') {
    if (saving) return

    setSaving(true)
    setError('')
    try {
      onUpdate(await updateSection(script.id, sectionId, action))
    } catch {
      setError('学習記録を保存できませんでした。')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <section className="panel practice-heading" aria-labelledby="practice-title">
        <h2 id="practice-title">{section.title}</h2>
        {section.setting && (
          <div className="section-setting">
            <h3>舞台設定</h3>
            <p className="muted setting-text">{section.setting}</p>
          </div>
        )}
        <div className="study-row">
          <p className="muted">
            練習 {section.practiceCount} 回
            {section.lastPracticedAt !== null && ` ・ 前回 ${practiceDate.format(section.lastPracticedAt)}`}
          </p>
          <div className="actions">
            <IconButton label="練習を記録" disabled={saving} onClick={() => void record(section.id, 'practice')}>
              <IconDeviceFloppy aria-hidden="true" />
            </IconButton>
            <IconButton label="覚えた" disabled={saving} aria-pressed={section.memorized}
              onClick={() => void record(section.id, 'toggle-memorized')}>
              {section.memorized ? <IconCheckbox aria-hidden="true" /> : <IconSquare aria-hidden="true" />}
            </IconButton>
          </div>
        </div>
        <div className="actions playback-actions">
          <IconButton className="primary" label="このセクションを連続再生" disabled={!tracks.size || !!microphone.capture}
            onClick={() => startPlayback([...tracks.values()])}>
            <IconPlaylist aria-hidden="true" />
          </IconButton>
          <IconButton label="再生を停止" disabled={!playingId} onClick={() => stopPlayback('再生を停止しました。')}>
            <IconPlayerStop aria-hidden="true" />
          </IconButton>
          <IconButton label={hidden ? 'セリフを表示' : 'セリフを隠す'} disabled={!section.entries.some(isDialogue)}
            onClick={() => setHidden(!hidden)}>
            {hidden ? <IconEye aria-hidden="true" /> : <IconEyeOff aria-hidden="true" />}
          </IconButton>
        </div>
        {(playbackStatus || !speechSupported) && (
          <p className="muted playback-note" role="status">
            {playbackStatus || 'このブラウザでは読み上げを利用できないため、このセクション内の登録済み音声を再生します。'}
          </p>
        )}
      </section>

      <audio ref={player} onEnded={() => {
        if (playback.current?.kind === 'audio' && player.current?.ended) nextTrack()
      }} onError={() => {
        if (playback.current?.kind === 'audio' && player.current?.error) {
          stopPlayback()
          setError('音声の読み込みに失敗しました。対応する音声ファイルに差し替えてください。')
        }
      }} />

      {error && <p className="panel error" role="alert">{error}</p>}
      {!microphone.supported && section.entries.some(isDialogue) && (
        <p className="muted">この環境ではマイク録音を利用できません。音声ファイルは登録できます。</p>
      )}
      <div className="script-scroll" role="region" aria-label={`${section.title}の台本本文`} tabIndex={0}>
        <ol className="script-page" role="list">
          {section.entries.map((entry) => {
            if (!isDialogue(entry)) {
              return (
                <li key={entry.id} className="stage-direction">
                  <span className="visually-hidden">ト書き</span>
                  <p>{entry.text}</p>
                </li>
              )
            }

            dialogueNumber += 1
            const number = entry.number ?? String(dialogueNumber)
            const speaker = entry.speakerId ? speakerNames.get(entry.speakerId) : entry.speaker
            const file = recordings?.get(entry.id)
            const track = tracks.get(entry.id)
            const playing = playingId === entry.id
            const capture = microphone.capture?.dialogueId === entry.id ? microphone.capture : null
            return (
              <li key={entry.id} className={playing ? 'dialogue is-playing' : 'dialogue'}>
                <h3 className="dialogue-heading">
                  {speaker && <span className="speaker">{speaker}</span>}
                  <span className="dialogue-number">
                    <span className="visually-hidden">セリフ </span>
                    {number}
                  </span>
                </h3>
                <p className="passage">
                  <span className={hidden ? 'reserved-hidden' : undefined}>{entry.text}</span>
                  <span className={hidden ? 'hidden-passage' : 'hidden-passage reserved-hidden'}>セリフを非表示にしています</span>
                </p>
                <div className="recording-row">
                  <div className="actions">
                    <IconButton label={track?.kind === 'speech' ? `セリフ ${number} を読み上げ` : `セリフ ${number} を再生`}
                      disabled={!track || !!microphone.capture} onClick={() => {
                        if (track) startPlayback([track])
                      }}>
                      <IconPlayerPlay aria-hidden="true" />
                    </IconButton>
                    <IconHint label={file ? '音声を差し替え' : '音声を登録'}>
                      <label className="upload-button icon-action">
                        <IconUpload aria-hidden="true" />
                        <input type="file" accept="audio/*,.m4a,.webm,.opus" disabled={saving || !recordings || !!microphone.capture}
                          aria-label={`セリフ ${number} の音声を${file ? '差し替え' : '登録'}`}
                          onChange={(event) => {
                            const selected = event.currentTarget.files?.[0]
                            event.currentTarget.value = ''
                            if (selected) void upload(entry.id, selected)
                          }} />
                      </label>
                    </IconHint>
                    {microphone.supported && (
                      <IconButton label={`セリフ ${number} を${file ? '録音で差し替え' : '録音'}`}
                        disabled={!recordings || saving || !!microphone.capture}
                        onClick={() => {
                          stopPlayback()
                          setError('')
                          void microphone.start(entry.id, number)
                        }}>
                        <IconMicrophone aria-hidden="true" />
                      </IconButton>
                    )}
                    <span className={file ? undefined : 'reserved-hidden'}>
                      <IconButton label={`セリフ ${number} の登録音声を削除`}
                        disabled={!file || saving || !!microphone.capture}
                        onClick={() => void removeAudio(entry.id, number)}>
                        <IconTrash aria-hidden="true" />
                      </IconButton>
                    </span>
                    {capture?.phase === 'recording' && (
                      <IconButton className="primary" label="録音を停止して保存" onClick={microphone.finish}>
                        <IconPlayerStop aria-hidden="true" />
                      </IconButton>
                    )}
                    {capture && capture.phase !== 'saving' && (
                      <IconButton label="録音をキャンセル" onClick={microphone.cancel}>
                        <IconX aria-hidden="true" />
                      </IconButton>
                    )}
                  </div>
                  <span className="recording-name muted" title={file?.name}>
                    {file?.name ?? (recordings ? '音声未登録' : '音声を読み込み中…')}
                  </span>
                </div>
                {capture && (
                  <p className="muted playback-note" role="status">
                    {capture.phase === 'requesting' && 'マイクの許可を待っています…'}
                    {capture.phase === 'recording' && '● 録音中'}
                    {capture.phase === 'saving' && '録音を保存中…'}
                  </p>
                )}
              </li>
            )
          })}
        </ol>
      </div>
    </>
  )
}
