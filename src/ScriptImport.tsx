import { useState } from 'react'
import { addScript, type Script, type ScriptDocument } from './library'
import { parseScriptMarkdown } from './scriptMarkdown'

export function ScriptImport({ onCreate }: { onCreate: (script: Script) => void }) {
  const [preview, setPreview] = useState<{ name: string; document: ScriptDocument } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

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

  return (
    <section className="panel" aria-labelledby="import-title">
      <div className="page-heading">
        <h2 id="import-title">Markdown から登録</h2>
        <label className="upload-button">
          ファイルを選ぶ
          <input type="file" accept=".md,.markdown,text/markdown" aria-label="台本の Markdown ファイル"
            disabled={busy} onChange={(event) => {
              const file = event.currentTarget.files?.[0]
              event.currentTarget.value = ''
              if (file) void read(file)
            }} />
        </label>
      </div>
      {preview && (
        <div className="import-preview">
          <h3>{preview.document.title}</h3>
          <p className="muted">{preview.name}</p>
          <p>登場人物 {preview.document.characters?.length ?? 0} 人
            {!!preview.document.characters?.length && ` ・ ${preview.document.characters.map(({ name }) => name).join('、')}`}
          </p>
          <ol className="script-preview-sections">
            {preview.document.sections.map((section, index) => (
              <li key={index}>{section.title}
                <span className="muted"> ・ セリフ {section.entries.filter(({ kind }) => kind === 'dialogue').length} 件</span>
              </li>
            ))}
          </ol>
          <div className="actions">
            <button type="button" disabled={busy} onClick={() => setPreview(null)}>取り消す</button>
            <button className="primary" type="button" disabled={busy} onClick={() => void register()}>
              {busy ? '保存中…' : '新しい台本として登録'}
            </button>
          </div>
        </div>
      )}
      {busy && !preview && <p className="muted" role="status">ファイルを読み込んでいます…</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}
