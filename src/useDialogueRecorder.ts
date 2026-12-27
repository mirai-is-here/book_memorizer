import { useCallback, useEffect, useRef, useState } from 'react'
import { recordedAudioFile } from './audioFiles'

type Capture = {
  dialogueId: string
  phase: 'requesting' | 'recording' | 'saving'
}

interface Session {
  sectionId: string
  stream?: MediaStream
  recorder?: MediaRecorder
  saveRequested: boolean
}

function release(stream?: MediaStream) {
  stream?.getTracks().forEach((track) => track.stop())
}

function microphoneError(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
      return 'マイクへのアクセスが許可されていません。ブラウザのサイト設定を確認してください。'
    }
    if (error.name === 'NotFoundError') return 'マイクが見つかりません。接続を確認してください。'
    if (error.name === 'NotReadableError') return 'マイクを使えません。接続や他のアプリの使用状況を確認してください。'
  }
  return '録音を開始できませんでした。マイクの設定を確認して、もう一度お試しください。'
}

function discard(current: Session) {
  if (current.recorder) {
    current.recorder.ondataavailable = null
    current.recorder.onstop = null
    current.recorder.onerror = null
    if (current.recorder.state !== 'inactive') {
      try { current.recorder.stop() } catch { /* Tracks are released below even if stopping fails. */ }
    }
  }
  release(current.stream)
}

export function useDialogueRecorder(
  sectionId: string,
  onRecorded: (dialogueId: string, file: File) => Promise<void>,
  onError: (message: string) => void,
) {
  const session = useRef<Session | null>(null)
  const [capture, setCapture] = useState<Capture | null>(null)
  const supported = typeof navigator.mediaDevices?.getUserMedia === 'function' && typeof MediaRecorder === 'function'

  const cancel = useCallback(() => {
    const current = session.current
    if (!current) return
    session.current = null
    discard(current)
    setCapture(null)
  }, [])

  useEffect(() => {
    if (session.current?.sectionId !== sectionId) cancel()
  }, [sectionId, cancel])

  useEffect(() => () => {
    const current = session.current
    if (current) {
      session.current = null
      discard(current)
    }
  }, [])

  function clear(current: Session) {
    if (session.current !== current) return false
    session.current = null
    release(current.stream)
    setCapture(null)
    return true
  }

  async function start(dialogueId: string, number: string) {
    if (!supported || session.current) return
    const current: Session = { sectionId, saveRequested: false }
    session.current = current
    setCapture({ dialogueId, phase: 'requesting' })

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (session.current !== current) {
        release(stream)
        return
      }

      current.stream = stream
      const recorder = new MediaRecorder(stream)
      current.recorder = recorder
      const chunks: Blob[] = []
      recorder.ondataavailable = ({ data }) => {
        if (data.size && session.current === current) chunks.push(data)
      }
      recorder.onerror = () => {
        if (clear(current)) onError('録音中にエラーが発生しました。もう一度お試しください。')
      }
      recorder.onstop = async () => {
        if (session.current !== current) return
        release(current.stream)
        if (!current.saveRequested || !chunks.length) {
          clear(current)
          onError('録音を保存できる音声がありません。もう一度録音してください。')
          return
        }

        try {
          await onRecorded(dialogueId, recordedAudioFile(chunks, recorder.mimeType, number))
        } catch {
          onError('録音を保存できませんでした。ブラウザの空き容量を確認してください。')
        } finally {
          clear(current)
        }
      }
      recorder.start()
      setCapture({ dialogueId, phase: 'recording' })
    } catch (error) {
      if (clear(current)) onError(microphoneError(error))
    }
  }

  function finish() {
    const current = session.current
    if (current?.recorder?.state !== 'recording') return
    current.saveRequested = true
    setCapture((active) => active && { ...active, phase: 'saving' })
    try {
      current.recorder.stop()
    } catch {
      clear(current)
      onError('録音を終了できませんでした。もう一度お試しください。')
    }
  }

  return { supported, capture, start, finish, cancel }
}
