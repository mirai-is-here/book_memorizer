import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { addScript, type Script, type ScriptDocument } from './library'
import { parseScriptMarkdown } from './scriptMarkdown'
import { formatDialogueNumber } from './scriptNumbers'
import { CharacterDetails } from './CharacterDetails'
import { createImportShareUrl, fetchScriptUrl } from './scriptUrlImport'

export function ScriptImport({ onCreate, mode = 'file' }: { onCreate: (script: Script) => void; mode?: 'file' | 'url' }) {
  const [preview, setPreview] = useState<{ name: string; document: ScriptDocument } | null>(null)
  const [working, setBusy] = useState(false)
  const [urlLoading, setUrlLoading] = useState(false)
  const busy = working || urlLoading
  const [error, setError] = useState('')
  const previewViewport = useRef<HTMLDivElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const [url, setUrl] = useState(() => mode === 'url' ? new URLSearchParams(window.location.search).get('import') ?? '' : '')
  const [shareUrl, setShareUrl] = useState('')
  const [shareStatus, setShareStatus] = useState('')
  const urlInput = useRef<HTMLInputElement>(null)
  const refocusUrlAfterCancel = useRef(false)
  const shareInput = useRef<HTMLInputElement>(null)
  const activeRequest = useRef<AbortController | null>(null)
  const requestNumber = useRef(0)

  function cancelLoading() {
    requestNumber.current += 1
    activeRequest.current?.abort()
    activeRequest.current = null
    setUrlLoading(false)
  }

  function cancelUrlLoading() {
    refocusUrlAfterCancel.current = true
    cancelLoading()
  }

  useEffect(() => {
    if (!urlLoading && refocusUrlAfterCancel.current) {
      refocusUrlAfterCancel.current = false
      requestAnimationFrame(() => urlInput.current?.focus())
    }
  }, [urlLoading])

  async function loadUrl(input: string) {
    cancelLoading()
    const request = requestNumber.current
    const controller = new AbortController()
    activeRequest.current = controller
    setPreview(null)
    setError('')
    setUrlLoading(true)
    const timeout = window.setTimeout(() => controller.abort('timeout'), 30000)
    try {
      const result = await fetchScriptUrl(input, controller.signal)
      if (request === requestNumber.current && !controller.signal.aborted) {
        setPreview({ name: result.name, document: parseScriptMarkdown(result.source) })
      }
    } catch (caught) {
      if (request === requestNumber.current) {
        setError(controller.signal.aborted
          ? '読み込みがタイムアウトしました。時間をおいて再度お試しください。'
          : caught instanceof Error ? caught.message : 'URLを読み込めませんでした。')
      }
    } finally {
      window.clearTimeout(timeout)
      if (request === requestNumber.current) {
        activeRequest.current = null
        setUrlLoading(false)
      }
    }
  }

  useEffect(() => {
    if (mode === 'url') {
      const location = new URL(window.location.href)
      if (location.searchParams.has('import')) {
        const initialUrl = location.searchParams.get('import') ?? ''
        location.searchParams.delete('import')
        location.hash = '/import-url'
        window.history.replaceState(window.history.state, '', location)
        void loadUrl(initialUrl)
      }
    }
    return () => {
      requestNumber.current += 1
      activeRequest.current?.abort()
    }
  }, [mode])

  async function copyShareLink() {
    try {
      const link = createImportShareUrl(url, window.location.href)
      setShareUrl(link)
      setError('')
      try {
        if (!navigator.clipboard?.writeText) throw new Error('unavailable')
        await navigator.clipboard.writeText(link)
        setShareStatus('共有リンクをコピーしました。')
      } catch {
        setShareStatus('共有リンクを選択してコピーしてください。')
        window.requestAnimationFrame(() => { shareInput.current?.focus(); shareInput.current?.select() })
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '共有リンクを作成できませんでした。')
    }
  }

  function submitUrl(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!busy) void loadUrl(url)
  }

  useLayoutEffect(() => {
    if (previewViewport.current) previewViewport.current.scrollTop = 0
  }, [preview])

  async function read(file: File) {
    setPreview(null)
    setError('')
    setBusy(true)
    try {
      const source = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
      setPreview({ name: file.name, document: parseScriptMarkdown(source) })
    } catch (caught) {
      setError(caught instanceof TypeError
        ? 'ファイルを UTF-8 の Markdown として読み込めませんでした。'
        : caught instanceof Error ? caught.message : 'ファイルを読み込めませんでした。')
    } finally {
      setBusy(false)
    }
  }

  async function register() {
    if (!preview || busy) return
    const { title, sections, setting, characters } = preview.document
    setBusy(true)
    setError('')
    try {
      onCreate(await addScript(title, sections, { setting, characters }))
    } catch {
      setError('台本を保存できませんでした。ブラウザの保存設定や空き容量を確認してください。')
      setBusy(false)
    }
  }

  const document = preview?.document
  const names = new Map(document?.characters?.map(({ id, name }) => [id, name]))

  return (
    <section className="panel import-page" aria-labelledby="import-title" aria-busy={busy}>
      <div className="page-heading">
        <h2 id="import-title">{mode === 'url' ? 'URLから登録' : 'Markdown から登録'}</h2>
        <div className="actions">
          <a className="button-link" href="#/" aria-disabled={working}
            onClick={(event) => { if (working) event.preventDefault() }}>キャンセル</a>
          {mode === 'file' && <label className="upload-button">
            ファイルを選ぶ
            <input ref={fileInput} type="file" accept=".md,.markdown,text/markdown" aria-label="台本の Markdown ファイル"
              disabled={busy} onChange={(event) => {
                const file = event.currentTarget.files?.[0]
                event.currentTarget.value = ''
                if (file) void read(file)
              }} />
          </label>}
        </div>
      </div>
      {mode === 'url' && <div className="url-import-controls">
        <form onSubmit={submitUrl}>
          <label htmlFor="script-url">台本の Markdown URL</label>
          <div className="url-import-row">
            <input ref={urlInput} id="script-url" type="url" value={url} required disabled={busy}
              placeholder="https://example.com/script.md" autoComplete="url" aria-describedby="url-import-help"
              onChange={(event) => {
                cancelLoading()
                setUrl(event.currentTarget.value)
                setPreview(null)
                setError('')
                setShareUrl('')
                setShareStatus('')
              }} />
            <div className="actions">
              <button type="submit" disabled={busy || !url.trim()}>{urlLoading ? '読み込み中…' : '読み込み'}</button>
              {urlLoading && <button type="button" onClick={cancelUrlLoading}>読み込みを取り消す</button>}
              <button type="button" disabled={working || !url.trim()} onClick={() => void copyShareLink()}>共有リンクをコピー</button>
            </div>
          </div>
        </form>
        <p className="muted" id="url-import-help">公開された HTTP(S) の Markdown を指定してください。別サイトからの読み込みには配信元の CORS 設定が必要です。</p>
        {shareUrl && <div className="url-share-link"><label htmlFor="import-share-url">共有リンク</label>
          <input ref={shareInput} id="import-share-url" value={shareUrl} readOnly onFocus={(event) => event.currentTarget.select()} />
        </div>}
        {shareStatus && <p className="muted" role="status">{shareStatus}</p>}
      </div>}
      {error && <p className="error import-feedback" role="alert" tabIndex={0}>{error}</p>}
      <div ref={previewViewport} className="import-preview-scroll" role={preview ? 'region' : undefined}
        aria-label={preview ? '読み込んだ台本のプレビュー' : undefined} tabIndex={preview ? 0 : undefined}>
        {preview && document && (
          <div className="import-preview">
            <h3>プレビュー：{document.title}</h3>
            <p className="muted">{preview.name}</p>
            {document.setting && <section><h4>台本全体のメモ</h4><p className="setting-text">{document.setting}</p></section>}
            {!!document.characters?.length && (
              <section>
                <h4>登場人物</h4>
                <CharacterDetails characters={document.characters} />
              </section>
            )}
            <h4>本文（{document.sections.length} セクション）</h4>
            {document.sections.map((section, sectionIndex) => (
              <section key={sectionIndex} className="import-preview-section">
                <h4>{section.title}</h4>
                {section.setting && <div className="section-setting"><h5>舞台設定</h5><p className="setting-text">{section.setting}</p></div>}
                {section.entries.map((entry, entryIndex) => (
                  <div key={entryIndex} className="import-preview-entry">
                    {entry.kind === 'dialogue' && <p className="muted">
                      {entry.number && `[${formatDialogueNumber(entry.number)}] `}{entry.speakerId ? names.get(entry.speakerId) : entry.speaker}
                    </p>}
                    <p className="setting-text">{entry.kind === 'stage-direction' ? `（${entry.text}）` : entry.text}</p>
                    {entry.kind === 'dialogue' && entry.reading && <p className="muted setting-text">読み：{entry.reading}</p>}
                  </div>
                ))}
              </section>
            ))}
          </div>
        )}
        {busy && !preview && <p className="muted" role="status">{mode === 'url' ? 'URLを読み込んでいます…' : 'ファイルを読み込んでいます…'}</p>}
      </div>
      {preview && <div className="actions decision-actions import-footer">
        <button type="button" disabled={busy} onClick={() => {
          setPreview(null)
          setError('')
          fileInput.current?.focus()
          urlInput.current?.focus()
        }}>選択を取り消す</button>
        <button className="primary" type="button" disabled={busy} onClick={() => void register()}>
          {busy ? '保存中…' : '内容を確認して登録'}
        </button>
      </div>}
    </section>
  )
}
