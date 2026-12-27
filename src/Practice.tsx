import { IconCalendarPlus, IconChevronDown, IconChevronUp, IconEye, IconEyeOff, IconMicrophone, IconPlayerPlay, IconPlaylist, IconPlayerStop, IconSquareCheck, IconTrash, IconUpload, IconX } from '@tabler/icons-react'
import { IconButton, IconHint } from './IconAction'
import { findScriptMatches } from './scriptSearch'
import { formatDialogueNumber } from './scriptNumbers'
import { ScrollArea } from '@mantine/core'
import { Virtuoso, type VirtuosoHandle } from 'react-virtuoso'
import { forwardRef, useCallback, useEffect, useMemo, useRef, useState, type HTMLAttributes } from 'react'
import { deleteRecording, isDialogue, loadRecordings, saveRecording, updateSection, practiceDate, type Script, type ScriptEntry, type Section } from './library'
import { useDialogueRecorder } from './useDialogueRecorder'

const VirtualList = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>((props, ref) => (
  <div {...props} ref={ref} style={{ ...props.style, paddingBottom: '30dvh' }}
    className={`script-page ${props.className ?? ''}`} role="list" />
))
VirtualList.displayName = 'VirtualList'

type Track = {
  entryId: string
  label: string
} & ({ kind: 'audio'; file: File } | { kind: 'speech'; text: string })

type SearchMatch = { entryId: string; index: number }

type Playback = {
  sectionId: string
  remaining: Track[]
  track: Track
  continuous: boolean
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
  const [continuousPlayback, setContinuousPlayback] = useState(false)
  const [playbackRate, setPlaybackRate] = useState(1)
  const [viewport, setViewport] = useState<HTMLDivElement | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchTargetId, setSearchTargetId] = useState<string | null>(null)
  const virtualizer = useRef<VirtuosoHandle>(null)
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

  const entryNumbers = useMemo(() => {
    const numbers = new Map<string, string>()
    const selectedIndex = script.sections.findIndex(({ id }) => id === section.id)
    let dialogueNumber = script.sections.slice(0, selectedIndex)
      .reduce((count, item) => count + item.entries.filter(isDialogue).length, 0)
    for (const entry of section.entries) {
      if (isDialogue(entry)) {
        dialogueNumber += 1
        numbers.set(entry.id, formatDialogueNumber(entry.number ?? String(dialogueNumber)))
      }
    }
    return numbers
  }, [script.sections, section])
  const tracks = new Map<string, Track>()
  if (recordings) {
    for (const entry of section.entries) {
      if (isDialogue(entry)) {
        const label = `セリフ ${entryNumbers.get(entry.id) ?? ''}`
        const file = recordings.get(entry.id)
        if (file) tracks.set(entry.id, { entryId: entry.id, label, kind: 'audio', file })
        else if (speechSupported) {
          tracks.set(entry.id, { entryId: entry.id, label, kind: 'speech', text: entry.reading?.trim() || entry.text })
        }
      }
    }
  }
  const speakerNames = new Map(script.characters?.map(({ id, name }) => [id, name]))
  const searchMatches = useMemo<SearchMatch[]>(() => {
    return findScriptMatches(section.entries, searchQuery, entryNumbers)
      .map((index) => ({ entryId: section.entries[index].id, index }))
  }, [searchQuery, section.entries, entryNumbers])
  const selectedMatchIndex = searchMatches.findIndex(({ entryId }) => entryId === searchTargetId)

  const stopPlayback = useCallback(() => {
    const previous = playback.current
    playback.current = null
    releaseSource(player.current, previous)
    setPlayingId(null)
    setContinuousPlayback(false)
  }, [])

  useEffect(() => {
    if (playback.current && playback.current.sectionId !== section.id) {
      stopPlayback()
    }
  }, [section.id, stopPlayback])

  useEffect(() => {
    setSearchQuery('')
    setSearchTargetId(null)
  }, [section.id])

  useEffect(() => {
    if (!playingId || !continuousPlayback) return
    const index = section.entries.findIndex(({ id }) => id === playingId)
    if (index < 0) return
    virtualizer.current?.scrollToIndex({ index, align: 'center', behavior: 'smooth' })
  }, [playingId, continuousPlayback, section.entries])

  useEffect(() => {
    if (!searchMatches.length) {
      if (searchTargetId !== null) setSearchTargetId(null)
      return
    }
    if (selectedMatchIndex >= 0) return
    const first = searchMatches[0]
    setSearchTargetId(first.entryId)
    setHidden(false)
    virtualizer.current?.scrollToIndex({ index: first.index, align: 'center', behavior: 'auto' })
  }, [searchMatches, searchTargetId, selectedMatchIndex])

  function playTracks([track, ...remaining]: Track[], rate = playbackRate, continuous = false) {
    const audio = player.current
    if (!audio || !track || microphone.capture) return

    stopPlayback()
    setPlayingId(track.entryId)
    setContinuousPlayback(continuous)
    if (track.kind === 'speech') {
      const utterance = new SpeechSynthesisUtterance(track.text)
      utterance.lang = 'ja-JP'
      utterance.rate = rate
      const japanese = window.speechSynthesis.getVoices().filter(({ lang }) => /^ja(?:[-_]|$)/i.test(lang))
      utterance.voice = japanese.find(({ localService }) => localService) ?? japanese[0] ?? null
      const current: Playback = { kind: 'speech', utterance, sectionId: section.id, remaining, track, continuous }
      playback.current = current
      utterance.onend = () => { if (playback.current === current) nextTrack() }
      const speechFailed = () => {
        if (playback.current !== current) return
        setError(`${track.label} を読み上げられませんでした。端末の日本語音声設定を確認するか、音声を登録してください。`)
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
    const current: Playback = { kind: 'audio', url, sectionId: section.id, remaining, track, continuous }
    playback.current = current
    audio.src = url
    audio.playbackRate = 1
    void audio.play().catch(() => {
      if (playback.current === current) {
        stopPlayback()
        setError('音声を再生できませんでした。再生ボタンを押し直すか、対応する音声ファイルに差し替えてください。')
      }
    })
  }

  function startPlayback(queue: Track[], continuous = false) {
    setError('')
    playTracks(queue, playbackRate, continuous)
  }

  function changePlaybackRate(rate: number) {
    setPlaybackRate(rate)
    const current = playback.current
    if (!current || current.kind === 'audio') return
    playTracks([current.track, ...current.remaining], rate, current.continuous)
  }

  function scrollToEntry(match: SearchMatch, behavior: 'auto' | 'smooth' = 'auto') {
    virtualizer.current?.scrollToIndex({ index: match.index, align: 'start', behavior })
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const row = [...(viewport?.querySelectorAll<HTMLElement>('[data-entry-id]') ?? [])]
        .find((element) => element.dataset.entryId === match.entryId)
      if (!row || !viewport) return
      const viewportTop = viewport.getBoundingClientRect().top
      const rowRect = row.getBoundingClientRect()
      if (rowRect.top < viewportTop || rowRect.bottom > viewport.getBoundingClientRect().bottom) {
        viewport.scrollTop += rowRect.top - viewportTop
      }
    }))
  }

  function selectSearchMatch(index: number) {
    if (!searchMatches.length) return
    const wrappedIndex = (index + searchMatches.length) % searchMatches.length
    const match = searchMatches[wrappedIndex]
    setSearchTargetId(match.entryId)
    setHidden(false)
    scrollToEntry(match)
  }

  function updateSearch(value: string) {
    setSearchQuery(value)
    const matches = findScriptMatches(section.entries, value, entryNumbers)
    if (!matches.length) {
      setSearchTargetId(null)
      return
    }
    const index = matches[0]
    setSearchTargetId(section.entries[index].id)
    setHidden(false)
    scrollToEntry({ entryId: section.entries[index].id, index })
  }

  function nextTrack() {
    const current = playback.current
    if (!current) return

    if (current.remaining.length) {
      playTracks(current.remaining, playbackRate, current.continuous)
    } else {
      stopPlayback()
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
      stopPlayback()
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
      <div className="practice-controls" role="region" aria-label="セクション情報と操作" tabIndex={0}>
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
                <IconCalendarPlus aria-hidden="true" />
              </IconButton>
              <IconButton className="memorized-action" label="覚えた" disabled={saving} aria-pressed={section.memorized}
                onClick={() => void record(section.id, 'toggle-memorized')}>
                <IconSquareCheck aria-hidden="true" stroke={section.memorized ? 2.5 : 1.5} />
              </IconButton>
            </div>
          </div>
          {!speechSupported && (
            <p className="muted playback-note" role="status">
              このブラウザでは読み上げを利用できないため、このセクション内の登録済み音声を再生します。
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
        {microphone.capture && (
          <div className="panel active-recording" role="region" aria-label="録音操作">
            <p role="status">セリフ {entryNumbers.get(microphone.capture.dialogueId) ?? ''} ・ {
              microphone.capture.phase === 'requesting' ? 'マイクの許可を待っています…'
                : microphone.capture.phase === 'recording' ? '録音中' : '録音を保存中…'
            }</p>
            <div className="actions">
              {microphone.capture.phase === 'recording' && (
                <IconButton className="primary" label="録音を停止して保存" onClick={microphone.finish}>
                  <IconPlayerStop aria-hidden="true" />
                </IconButton>
              )}
              {microphone.capture.phase !== 'saving' && (
                <IconButton label="録音をキャンセル" onClick={microphone.cancel}>
                  <IconX aria-hidden="true" />
                </IconButton>
              )}
            </div>
          </div>
        )}
        <div className="script-toolbar">
          <div className="script-search" role="search" aria-label="台本本文・セリフ番号を検索">
            <label className="visually-hidden" htmlFor="practice-script-search">セクション内を検索</label>
            <input id="practice-script-search" type="search" value={searchQuery}
              placeholder="本文・#番号を検索" autoComplete="off" onChange={(event) => updateSearch(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') updateSearch('')
                if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
                  event.preventDefault()
                  selectSearchMatch(selectedMatchIndex + 1)
                }
              }} />
            <span className="search-count" role="status" aria-live="polite" aria-atomic="true">
              {searchQuery.trim() ? searchMatches.length
                ? `${selectedMatchIndex + 1} / ${searchMatches.length} 件`
                : '一致なし' : ''}
            </span>
            <IconButton label="前の一致" disabled={!searchMatches.length}
              onClick={() => selectSearchMatch((selectedMatchIndex < 0 ? 0 : selectedMatchIndex) - 1)}>
              <IconChevronUp aria-hidden="true" />
            </IconButton>
            <IconButton label="次の一致" disabled={!searchMatches.length}
              onClick={() => selectSearchMatch(selectedMatchIndex + 1)}>
              <IconChevronDown aria-hidden="true" />
            </IconButton>
          </div>
          <div className="actions playback-actions">
            <label className="playback-speed">
              速度
              <select value={playbackRate} aria-label="読み上げ速度" aria-describedby="playback-rate-help"
                onChange={(event) => changePlaybackRate(Number(event.currentTarget.value))}>
                <option value={0.5}>0.5×</option>
                <option value={0.75}>0.75×</option>
                <option value={1}>1×</option>
                <option value={1.25}>1.25×</option>
                <option value={1.5}>1.5×</option>
                <option value={2}>2×</option>
              </select>
            </label>
            <span className="visually-hidden" id="playback-rate-help">
              速度はブラウザ読み上げに適用されます。読み上げ中に変更すると現在のセリフを先頭から再開します。登録音声は常に等倍で再生します。
            </span>
            <IconButton className="playback-action" label="このセクションを連続再生" disabled={!tracks.size || !!microphone.capture}
              onClick={() => startPlayback([...tracks.values()], true)}>
              <IconPlaylist aria-hidden="true" />
            </IconButton>
            <IconButton className="playback-action" label="再生を停止" disabled={!playingId} onClick={() => stopPlayback()}>
              <IconPlayerStop aria-hidden="true" />
            </IconButton>
            <IconButton label={hidden ? 'セリフを表示' : 'セリフを隠す'} disabled={!section.entries.some(isDialogue)}
              onClick={() => setHidden(!hidden)}>
              {hidden ? <IconEyeOff aria-hidden="true" /> : <IconEye aria-hidden="true" />}
            </IconButton>
          </div>
        </div>
      </div>
      <ScrollArea className="script-scroll" type="auto" viewportRef={setViewport}
        viewportProps={{ role: 'region', 'aria-label': `${section.title}の台本本文`, tabIndex: 0 }}>
        {viewport && (
          <Virtuoso ref={virtualizer} data={section.entries} customScrollParent={viewport} useWindowScroll={false}
            components={{ List: VirtualList }}
            computeItemKey={(_index, entry) => entry.id}
            itemContent={(index, entry) => renderEntry(entry, index)} />
        )}
      </ScrollArea>
    </>
  )

  function renderEntry(entry: ScriptEntry, _index: number) {
            if (!isDialogue(entry)) {
              return (
                <li key={entry.id} data-entry-id={entry.id}
                  className={entry.id === searchTargetId ? 'stage-direction is-search-current' : entry.id === playingId ? 'stage-direction is-playing' : 'stage-direction'}
                  aria-current={entry.id === searchTargetId ? 'true' : undefined}>
                  <span className="visually-hidden">ト書き</span>
                  <p>{entry.text}</p>
                </li>
              )
            }

            const number = entryNumbers.get(entry.id) ?? ''
            const speaker = entry.speakerId ? speakerNames.get(entry.speakerId) : entry.speaker
            const file = recordings?.get(entry.id)
            const track = tracks.get(entry.id)
            const playing = playingId === entry.id
            return (
              <li key={entry.id} data-entry-id={entry.id}
                className={[playing ? 'dialogue is-playing' : 'dialogue', entry.id === searchTargetId ? 'is-search-current' : ''].join(' ')}
                aria-current={entry.id === searchTargetId ? 'true' : undefined}>
                <div className="dialogue-header">
                  <h3 className="dialogue-heading">
                    <span className="dialogue-number">
                      <span className="visually-hidden">セリフ </span>
                      {number}
                    </span>
                    <span className="speaker">{speaker || <span className="visually-hidden">セリフ {number}</span>}</span>
                  </h3>
                  <div className="actions dialogue-actions">
                    {file && (
                      <IconButton label={`セリフ ${number} の登録音声を削除`}
                        disabled={saving || !!microphone.capture}
                        onClick={() => void removeAudio(entry.id, number)}>
                        <IconTrash aria-hidden="true" />
                      </IconButton>
                    )}
                    <IconButton className="playback-action" label={playing ? `セリフ ${number} を停止` : track?.kind === 'speech' ? `${track.label} を読み上げ` : `${track?.label ?? `セリフ ${number}`} を再生`}
                      disabled={!track || !!microphone.capture} onClick={() => {
                        if (playing) stopPlayback()
                        else if (track) startPlayback([track])
                      }}>
                      {playing ? <IconPlayerStop aria-hidden="true" /> : <IconPlayerPlay aria-hidden="true" />}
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
                  </div>
                </div>
                <p className="passage">
                  <span className={hidden ? 'reserved-hidden' : undefined}>{entry.text}</span>
                  <span className={hidden ? 'hidden-passage' : 'hidden-passage reserved-hidden'}>セリフを非表示にしています</span>
                </p>
              </li>
            )
          }
}
