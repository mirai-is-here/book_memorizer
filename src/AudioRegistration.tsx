import { Modal } from '@mantine/core'
import { useCallback, useEffect, useRef, useState } from 'react'
import { isAudioFile } from './audioFiles'
import { useDialogueRecorder } from './useDialogueRecorder'

interface AudioRegistrationProps {
  entryId: string
  number: string
  text: string
  speaker?: string
  existingFile?: File
  initialMode: 'file' | 'record'
  onRegister: (file: File) => Promise<void>
  onClose: () => void
}

export function AudioRegistration(props: AudioRegistrationProps) {
  const [draft, setDraft] = useState<{ file: File; source: 'file' | 'record' } | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [audition, setAudition] = useState<'existing' | 'draft' | null>(null)
  const player = useRef<HTMLAudioElement>(null)
  const sourceUrl = useRef<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const recordingControls = useRef<HTMLDivElement>(null)
  const recordingStart = useRef<HTMLButtonElement>(null)
  const auditionButton = useRef<HTMLButtonElement>(null)
  const previousCapture = useRef(false)
  const previousDraft = useRef<typeof draft>(null)
  const microphone = useDialogueRecorder(props.entryId, async (_id, file) => {
    setDraft({ file, source: 'record' })
  }, setError)
  const capturing = !!microphone.capture

  useEffect(() => {
    const wasCapturing = previousCapture.current
    previousCapture.current = capturing
    const frame = requestAnimationFrame(() => {
      if (capturing) recordingControls.current?.focus()
      else if (wasCapturing) (draft ? auditionButton.current : recordingStart.current)?.focus()
    })
    return () => cancelAnimationFrame(frame)
  }, [capturing])

  const stopAudition = useCallback(() => {
    const audio = player.current
    if (audio) {
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
    }
    if (sourceUrl.current) URL.revokeObjectURL(sourceUrl.current)
    sourceUrl.current = null
    setAudition(null)
  }, [])

  useEffect(() => {
    const audio = player.current
    return () => {
      audio?.pause()
      audio?.removeAttribute('src')
      audio?.load()
      if (sourceUrl.current) URL.revokeObjectURL(sourceUrl.current)
      sourceUrl.current = null
    }
  }, [])

  function close() {
    if (saving) return
    microphone.cancel()
    stopAudition()
    props.onClose()
  }

  function listen(file: File, kind: 'existing' | 'draft') {
    if (saving || capturing) return
    const previous = audition
    stopAudition()
    if (previous === kind) return
    const audio = player.current
    if (!audio) return
    const url = URL.createObjectURL(file)
    sourceUrl.current = url
    audio.src = url
    audio.playbackRate = 1
    setError('')
    setAudition(kind)
    void audio.play().catch(() => {
      if (sourceUrl.current !== url) return
      stopAudition()
      setError('音声を試聴できませんでした。対応する音声ファイルを選び直すか、録音してください。')
    })
  }

  async function register() {
    if (!draft || saving || capturing) return
    setSaving(true)
    setError('')
    stopAudition()
    try {
      await props.onRegister(draft.file)
      props.onClose()
    } catch {
      setError('音声を登録できませんでした。ブラウザの保存設定や空き容量を確認してください。')
      setSaving(false)
    }
  }

  return <Modal opened onClose={close} title={`セリフ ${props.number} の音声登録`}
    returnFocus={false} closeOnEscape={!saving} closeOnClickOutside={false} withCloseButton={!saving}
    closeButtonProps={{ 'aria-label': '閉じる' }} transitionProps={{ duration: 0 }}>
    <div className="audio-registration">
      {props.speaker && <p className="muted">{props.speaker}</p>}
      <div className="reading-source" role="region" aria-label="対象のセリフ" tabIndex={0}>{props.text}</div>
      {props.existingFile && <div className="audio-registration-group">
        <p className="muted">登録すると現在の音声を差し替えます。</p>
        <button type="button" disabled={saving || capturing} onClick={() => listen(props.existingFile!, 'existing')}>
          {audition === 'existing' ? '試聴を停止' : '登録済み音声を試聴'}
        </button>
      </div>}
      <div className="audio-registration-group">
        <div className="actions">
          <button type="button" disabled={saving || capturing} data-autofocus={props.initialMode === 'file' || !microphone.supported || undefined}
            onClick={() => fileInput.current?.click()}>ファイルを選ぶ</button>
          {microphone.supported && !capturing && <button ref={recordingStart} type="button" disabled={saving}
            data-autofocus={props.initialMode === 'record' || undefined} onClick={() => {
              stopAudition()
              setError('')
              previousDraft.current = draft
              void microphone.start(props.entryId, props.number)
            }}>録音を開始</button>}
        </div>
        <input ref={fileInput} type="file" hidden aria-hidden="true" tabIndex={-1}
          accept="audio/*,.m4a,.webm,.opus" aria-label="登録する音声ファイル" disabled={saving || capturing}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (!file) return
            stopAudition()
            if (!isAudioFile(file)) {
              setDraft(null)
              setError('再生する音声ファイルを選んでください。')
              return
            }
            setError('')
            setDraft({ file, source: 'file' })
          }} />
        {!microphone.supported && <p className="muted">この環境ではマイク録音を利用できません。音声ファイルを選択してください。</p>}
        {microphone.capture && <div ref={recordingControls} role="region" aria-label="録音操作" tabIndex={-1} className="audio-recording-controls">
          <p role="status">{microphone.capture.phase === 'requesting' ? 'マイクの許可を待っています…'
            : microphone.capture.phase === 'recording' ? '録音中' : '録音した音声を準備しています…'}</p>
          <div className="actions">
            {microphone.capture.phase === 'recording' && <button type="button" onClick={microphone.finish}>録音を停止</button>}
            <button type="button" onClick={() => {
              microphone.cancel()
              setDraft(previousDraft.current)
            }}>録音をキャンセル</button>
          </div>
        </div>}
      </div>
      {draft && <div className="audio-registration-group">
        <p role="status">{draft.source === 'record' ? '録音した音声' : '選択した音声'}（未登録）</p>
        <div className="actions">
          <button ref={auditionButton} type="button" disabled={saving || capturing} onClick={() => listen(draft.file, 'draft')}>
            {audition === 'draft' ? '試聴を停止' : '音声を試聴'}
          </button>
          {draft.source === 'record' && !capturing && <button type="button" disabled={saving} onClick={() => {
            stopAudition()
            setDraft(null)
            requestAnimationFrame(() => recordingStart.current?.focus())
          }}>録音した音声を取り消す</button>}
        </div>
      </div>}
      <audio ref={player} onEnded={stopAudition} onError={() => {
        if (!sourceUrl.current) return
        stopAudition()
        setError('音声を試聴できませんでした。対応する音声ファイルを選び直すか、録音してください。')
      }} />
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions decision-actions">
        <button type="button" disabled={saving} onClick={close}>キャンセル</button>
        <button className="primary" type="button" disabled={!draft || saving || capturing} onClick={() => void register()}>
          {saving ? '登録中…' : '登録'}
        </button>
      </div>
    </div>
  </Modal>
}
