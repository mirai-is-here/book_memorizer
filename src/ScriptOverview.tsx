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
  const memorized = script.sections.filter(({ memorized }) => memorized).length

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
      <section className="panel overview-info" aria-labelledby="overview-title" tabIndex={0}>
        <div className="page-heading">
          <h2 id="overview-title">{script.title}</h2>
          <IconButton label="Markdown を書き出す" onClick={() => downloadScript(script)}>
            <IconDownload aria-hidden="true" />
          </IconButton>
        </div>
        {!!script.characters?.length && (
          <section aria-labelledby="characters-title">
            <h3 id="characters-title">登場人物</h3>
            <dl className="character-details">
              {script.characters.map((character) => (
                <div key={character.id} className={character.description ? 'character-detail' : 'character-detail character-name-only'}>
                  <dt>{character.name}</dt>
                  <dd className="muted setting-text">{character.description ?? ''}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        <form className="setting-form" onSubmit={saveSetting}>
          <label htmlFor="stage-setting">メモ</label>
          <textarea id="stage-setting" rows={4} value={setting} disabled={saving}
            placeholder="時代・場所・登場人物など"
            onChange={(event) => { setSetting(event.currentTarget.value); setSaved(false); setError('') }} />
          {error && <p className="error" role="alert">{error}</p>}
          <div className="actions decision-actions">
            {saved && <span role="status" className="muted">保存しました。</span>}
            <button disabled={saving || setting.trim() === (script.setting ?? '')}>
              {saving ? '保存中…' : 'メモを保存'}
            </button>
          </div>
        </form>
      </section>
      <section className="panel overview-sections" aria-labelledby="overview-sections-title">
        <h3 id="overview-sections-title" className="visually-hidden">セクション一覧</h3>
        <div className="overview-progress">
          <progress className="script-progress" aria-label="覚えたセクション"
            aria-valuetext={`${memorized} / ${script.sections.length}`}
            value={memorized} max={Math.max(1, script.sections.length)} />
          <span aria-hidden="true">{memorized} / {script.sections.length}</span>
        </div>
        <div className="overview-sections-scroll" role="region" aria-labelledby="overview-sections-title" tabIndex={0}>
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
        </div>
      </section>
    </>
  )
}
