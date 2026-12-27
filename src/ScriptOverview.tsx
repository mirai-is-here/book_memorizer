import { IconCheck, IconDownload } from '@tabler/icons-react'
import { IconButton } from './IconAction'
import { useState, type FormEvent } from 'react'
import { isDialogue, practiceDate, updateSetting, type Script } from './library'
import { scriptHref } from './routes'
import { writeScriptMarkdown } from './scriptMarkdown'

function downloadScript(script: Script) {
  const file = new Blob([writeScriptMarkdown(script)], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  const filename = script.title.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
  link.download = `${filename}.md`
  link.href = url
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

interface ScriptOverviewProps {
  script: Script
  onUpdate: (script: Script) => void
}

export function ScriptOverview({ script, onUpdate }: ScriptOverviewProps) {
  const [setting, setSetting] = useState(script.setting ?? '')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const memorized = script.sections.filter((section) => section.memorized).length

  async function saveSetting(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || setting.trim() === (script.setting ?? '')) return
    setSaving(true)
    setError('')
    try {
      const updated = await updateSetting(script.id, setting.trim())
      onUpdate(updated)
      setSetting(updated.setting ?? '')
      setSaved(true)
    } catch {
      setError('台本全体のメモを保存できませんでした。')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <section className="panel" aria-labelledby="overview-title">
        <div className="page-heading">
          <h2 id="overview-title">{script.title}</h2>
          <IconButton label="Markdown を書き出す" onClick={() => downloadScript(script)}>
            <IconDownload aria-hidden="true" />
          </IconButton>
        </div>
        {!!script.characters?.length && (
          <section aria-labelledby="characters-title">
            <h3 id="characters-title">登場人物</h3>
            <ul className="character-list">
              {script.characters.map((character) => (
                <li key={character.id}>
                  <strong>{character.name}</strong>
                  {character.description && <p className="muted setting-text">{character.description}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}
        <form className="setting-form" onSubmit={saveSetting}>
          <label htmlFor="stage-setting">台本全体のメモ</label>
          <textarea id="stage-setting" rows={4} value={setting} disabled={saving}
            placeholder="時代・場所・登場人物など"
            onChange={(event) => { setSetting(event.currentTarget.value); setSaved(false); setError('') }} />
          <div className="actions">
            <button disabled={saving || setting.trim() === (script.setting ?? '')}>
              {saving ? '保存中…' : 'メモを保存'}
            </button>
            {saved && <span role="status" className="muted">保存しました。</span>}
          </div>
          {error && <p className="error" role="alert">{error}</p>}
        </form>
      </section>
      <section className="panel" aria-labelledby="progress-title">
        <h3 id="progress-title">暗記進捗</h3>
        <div className="progress-row">
          <progress aria-label="覚えたセクション" value={memorized} max={script.sections.length} />
          <span>{memorized} / {script.sections.length} セクション習得</span>
        </div>
        <ul className="script-list overview-list">
          {script.sections.map((section) => (
            <li key={section.id}>
              <a href={scriptHref(script.id, section.id)}>
                <span className="section-link-title">
                  <span className={section.memorized ? 'memorized-status is-memorized' : 'memorized-status'}
                    role="img" aria-label={section.memorized ? '習得済み' : '未習得'}>
                    <IconCheck aria-hidden="true" stroke={section.memorized ? 3 : 1.5} />
                  </span>
                  <strong>{section.title}</strong>
                </span>
                <span>セリフ {section.entries.filter(isDialogue).length} 件 ・ 練習 {section.practiceCount} 回
                  {section.lastPracticedAt !== null && ` ・ 前回 ${practiceDate.format(section.lastPracticedAt)}`}
                </span>
              </a>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}
