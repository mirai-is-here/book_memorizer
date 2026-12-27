import { useLayoutEffect, useRef, useState } from 'react'
import { addScript, type Script, type ScriptDocument } from './library'
import { parseScriptMarkdown } from './scriptMarkdown'
import { formatDialogueNumber } from './scriptNumbers'

export function ScriptImport({ onCreate }: { onCreate: (script: Script) => void }) {
  const [preview, setPreview] = useState<{ name: string; document: ScriptDocument } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const previewViewport = useRef<HTMLDivElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)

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
        <h2 id="import-title">Markdown から登録</h2>
        <div className="actions">
          <a className="button-link" href="#/" aria-disabled={busy}
            onClick={(event) => { if (busy) event.preventDefault() }}>キャンセル</a>
          <label className="upload-button">
            ファイルを選ぶ
            <input ref={fileInput} type="file" accept=".md,.markdown,text/markdown" aria-label="台本の Markdown ファイル"
              disabled={busy} onChange={(event) => {
                const file = event.currentTarget.files?.[0]
                event.currentTarget.value = ''
                if (file) void read(file)
              }} />
          </label>
        </div>
      </div>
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
                <ul className="character-list">
                  {document.characters.map((character) => (
                    <li key={character.id}><strong>{character.name}</strong>
                      {character.description && <p className="setting-text">{character.description}</p>}
                    </li>
                  ))}
                </ul>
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
        {busy && !preview && <p className="muted" role="status">ファイルを読み込んでいます…</p>}
      </div>
      {preview && <div className="actions decision-actions import-footer">
        <button type="button" disabled={busy} onClick={() => {
          setPreview(null)
          setError('')
          fileInput.current?.focus()
        }}>選択を取り消す</button>
        <button className="primary" type="button" disabled={busy} onClick={() => void register()}>
          {busy ? '保存中…' : '内容を確認して登録'}
        </button>
      </div>}
    </section>
  )
}
