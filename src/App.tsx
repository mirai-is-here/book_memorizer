import { useEffect, useRef, useState, type FormEvent } from 'react'
import { IconMenu2, IconTrash } from '@tabler/icons-react'
import { Drawer, Modal } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { ScriptNavigation } from './ScriptNavigation'
import { addScript, deleteScript, listScripts, parseScript, type Script } from './library'
import { IconButton } from './IconAction'
import { Practice } from './Practice'
import { PracticeHistory } from './PracticeHistory'
import { ScriptOverview } from './ScriptOverview'
import { ScriptImport } from './ScriptImport'
import { parseScriptMarkdown } from './scriptMarkdown'
import { readRoute, scriptHref } from './routes'

const sampleId = 'sample:until-the-rain-stops'
const loadSample = import.meta.env.MODE === 'development'
  ? () => import('./samples/until-the-rain-stops.txt?raw')
  : undefined
const loadLayoutTestSample = import.meta.env.MODE === 'development'
  ? () => import('./samples/layout-stress-test.md?raw')
  : undefined

interface ScriptFormProps {
  onCreate: (script: Script) => void
}

function ScriptForm({ onCreate }: ScriptFormProps) {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const sections = parseScript(body)
  const entries = sections.flatMap((section) => section.entries)
  const dialogueCount = entries.filter(({ kind }) => kind === 'dialogue').length

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || !title.trim() || !sections.length) return

    setSaving(true)
    setError('')
    try {
      onCreate(await addScript(title.trim(), sections))
    } catch {
      setError('台本を保存できませんでした。ブラウザの保存設定や空き容量を確認してください。')
      setSaving(false)
    }
  }

  return (
    <section className="panel editor page-scroll" aria-labelledby="editor-title" tabIndex={0}>
      <div className="page-heading">
        <h2 id="editor-title">新しい台本</h2>
        <div className="actions">
          <a className="button-link" href="#/">キャンセル</a>
        </div>
      </div>
      <p className="muted" id="script-format">
        セクションは「## 見出し」で区切ります。セリフは1行ずつ「役名：セリフ」、ト書きは「（動きや場面の説明）」と入力してください。
      </p>
      <form onSubmit={submit}>
        <label htmlFor="script-title">台本のタイトル</label>
        <input
          id="script-title" type="text" value={title} onChange={(event) => setTitle(event.target.value)}
          placeholder="例：発表の練習" required disabled={saving}
        />
        <label htmlFor="script-body">本文</label>
        <textarea
          id="script-body" value={body} onChange={(event) => setBody(event.target.value)}
          placeholder={'## 登場\n（舞台上手から葵が入る）\n葵：待たせてごめん。\n蓮：ちょうど今、着いたところ。\n\n## 出発\n蓮：そろそろ行こうか。\n葵：うん、行こう。'}
          rows={8} required disabled={saving} aria-describedby="script-format section-count"
        />
        {error && <p className="error" role="alert">{error}</p>}
        <div className="form-footer">
          <span className="muted" id="section-count">
            {sections.length} セクション ・ セリフ {dialogueCount} 件 ・ ト書き {entries.length - dialogueCount} 件
          </span>
          <div className="actions decision-actions">
            <button className="primary" type="submit" disabled={saving || !title.trim() || !sections.length}>
              {saving ? '保存中…' : '登録'}
            </button>
          </div>
        </div>
      </form>
    </section>
  )
}

export function App() {
  const [scripts, setScripts] = useState<Script[] | null>(null)
  const [route, setRoute] = useState(readRoute)
  const compact = useMediaQuery('(max-width: 800px)', undefined, { getInitialValueInEffect: false })
  const [navigationOpen, setNavigationOpen] = useState(false)

  useEffect(() => {
    if (!compact && navigationOpen) {
      window.requestAnimationFrame(() => document.querySelector<HTMLAnchorElement>('aside.library a[aria-current="page"]')?.focus())
    }
    setNavigationOpen(false)
  }, [route, compact])
  const [openingSample, setOpeningSample] = useState(false)
  const [error, setError] = useState('')
  const [deletionTarget, setDeletionTarget] = useState<Script | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deletionError, setDeletionError] = useState('')
  const [deletionStatus, setDeletionStatus] = useState('')
  const deletionTrigger = useRef<HTMLButtonElement | null>(null)
  const libraryHeading = useRef<HTMLHeadingElement>(null)

  function closeDeletion() {
    if (deleting) return
    setDeletionTarget(null)
    setDeletionError('')
    requestAnimationFrame(() => {
      if (deletionTrigger.current?.isConnected) deletionTrigger.current.focus({ preventScroll: true })
      else libraryHeading.current?.focus({ preventScroll: true })
    })
  }

  async function confirmDeletion() {
    if (!deletionTarget || deleting) return
    setDeleting(true)
    setDeletionError('')
    try {
      await deleteScript(deletionTarget.id)
      const index = scripts?.findIndex(({ id }) => id === deletionTarget.id) ?? 0
      const remaining = scripts?.filter(({ id }) => id !== deletionTarget.id) ?? []
      const focusId = remaining[Math.min(Math.max(index, 0), remaining.length - 1)]?.id
      setScripts((items) => items?.filter(({ id }) => id !== deletionTarget.id) ?? null)
      setDeletionStatus(`台本「${deletionTarget.title}」を削除しました。`)
      setDeletionTarget(null)
      requestAnimationFrame(() => {
        const next = focusId ? document.querySelector<HTMLButtonElement>(`[data-script-delete="${CSS.escape(focusId)}"]`) : null
        if (next) next.focus()
        else libraryHeading.current?.focus({ preventScroll: true })
      })
    } catch {
      setDeletionError('台本を削除できませんでした。ブラウザの保存設定を確認し、もう一度お試しください。')
    } finally {
      setDeleting(false)
    }
  }

  useEffect(() => {
    const onHashChange = () => setRoute(readRoute())
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  useEffect(() => {
    let active = true
    listScripts().then((items) => {
      if (active) setScripts(items)
    }).catch(() => {
      if (active) setError('台本を読み込めませんでした。ブラウザの保存設定をご確認ください。')
    })
    return () => { active = false }
  }, [])

  const script = route.page === 'script' || route.page === 'history' ? scripts?.find(({ id }) => id === route.scriptId) : undefined
  const sectionId = route.page === 'script' ? route.sectionId : undefined
  const section = script?.sections.find(({ id }) => id === sectionId)
  const missing = route.page === 'missing' || ((route.page === 'script' || route.page === 'history') && !script) || (route.page === 'script' && sectionId && !section)

  function updateScript(script: Script) {
    setScripts((items) => items?.some(({ id }) => id === script.id)
      ? items.map((item) => item.id === script.id ? script : item)
      : [script, ...(items ?? [])])
  }

  function openScript(script: Script) {
    updateScript(script)
    window.location.hash = scriptHref(script.id)
  }

  async function openSample() {
    if (!loadSample || !scripts || openingSample) return
    setError('')
    setOpeningSample(true)
    try {
      const { default: sampleText } = await loadSample()
      const sample = await addScript('雨が止むまで', parseScript(sampleText), {
        savedId: sampleId,
        setting: '雨の夕方、閉館間際の小さな図書館。受付の凪と、傘を探しに来た透が登場します。',
      })
      openScript(sample)
    } catch {
      setError('サンプル台本を保存できませんでした。ブラウザの保存設定や空き容量を確認してください。')
    } finally {
      setOpeningSample(false)
    }
  }

  async function openLayoutTestSample() {
    if (!loadLayoutTestSample || !scripts || openingSample) return
    setError('')
    setOpeningSample(true)
    try {
      const { default: sampleText } = await loadLayoutTestSample()
      const document = parseScriptMarkdown(sampleText)
      const sample = await addScript(document.title, document.sections, {
        savedId: 'sample:layout-stress-test',
        setting: document.setting,
        characters: document.characters,
      })
      openScript(sample)
    } catch {
      setError('表示確認用の台本を保存できませんでした。ブラウザの保存設定や空き容量を確認してください。')
    } finally {
      setOpeningSample(false)
    }
  }

  return (
    <main className={`${script ? 'layout' : 'layout layout-wide'}${section ? ' layout-practice' : ''}${script && (route.page !== 'script' || !sectionId) ? ' layout-overview' : ''}`}>
        {script && !compact && (
          <aside className="panel library" aria-label="台本内のナビゲーション" tabIndex={0}>
            <ScriptNavigation script={script} sectionId={sectionId} historyActive={route.page === 'history'} />
          </aside>
        )}

        <div className={script && section ? 'workspace workspace-practice'
          : script && (route.page !== 'script' || !sectionId) ? 'workspace workspace-overview' : 'workspace'}>
          {script && compact && <div className="mobile-section-navigation">
            <button className="mobile-navigation-trigger" type="button" aria-label="台本ナビゲーションを開く"
              aria-haspopup="dialog" aria-expanded={navigationOpen}
              aria-controls="section-navigation-drawer-body" onClick={() => setNavigationOpen(true)}>
              <IconMenu2 aria-hidden="true" />
            </button>
          </div>}
          {error && <p className="panel error" role="alert">{error}</p>}
          {!scripts && !error && <p className="panel page-scroll" role="status">台本を読み込んでいます…</p>}
          {scripts && missing && (
            <section className="panel page-scroll" tabIndex={0}>
              <h2>{script && sectionId ? 'セクションが見つかりません' : '台本またはセクションが見つかりません'}</h2>
              {script && sectionId
                ? <a className="button-link guidance-link" href={scriptHref(script.id)}>台本概要に戻る</a>
                : <a className="button-link guidance-link" href="#/">台本一覧に戻る</a>}
            </section>
          )}
          {scripts && route.page === 'library' && (
            <section className="panel page-scroll" aria-labelledby="library-title" tabIndex={0}>
              <div className="page-heading">
                <h2 ref={libraryHeading} id="library-title" tabIndex={-1}>台本一覧</h2>
                <div className="actions">
                  {loadSample && (
                    <button type="button" disabled={openingSample} onClick={() => void openSample()}>
                      {openingSample ? '読み込み中…' : 'サンプル台本を開く'}
                    </button>
                  )}
                  {loadLayoutTestSample && (
                    <button type="button" disabled={openingSample} onClick={() => void openLayoutTestSample()}>
                      {openingSample ? '読み込み中…' : '長文表示確認用台本を開く'}
                    </button>
                  )}
                  <a className="button-link" href="#/new">＋ 手入力で登録</a>
                  <a className="button-link" href="#/import-url">URLから登録</a>
                  <a className="button-link primary" href="#/import">Markdownから登録</a>
                </div>
              </div>
              {scripts.length ? (
                <ul className="script-list overview-list">
                  {scripts.map((item) => (
                    <li key={item.id} className="library-script-row">
                      <a href={scriptHref(item.id)}>
                        <strong>{item.title}</strong>
                        <span>覚えたセクション {item.sections.filter(({ memorized }) => memorized).length} / {item.sections.length}</span>
                      </a>
                      <IconButton label="台本を削除" aria-label={`台本「${item.title}」を削除`}
                        data-script-delete={item.id} onClick={(event) => {
                          deletionTrigger.current = event.currentTarget
                          setDeletionStatus('')
                          setDeletionError('')
                          setDeletionTarget(item)
                        }}>
                        <IconTrash aria-hidden="true" />
                      </IconButton>
                    </li>
                  ))}
                </ul>
              ) : <p className="muted">登録された台本はありません。</p>}
            </section>
          )}
          {scripts && route.page === 'new' && (
            <ScriptForm onCreate={openScript} />
          )}
          {scripts && route.page === 'import' && (
            <ScriptImport key="file" onCreate={openScript} />
          )}
          {scripts && route.page === 'import-url' && (
            <ScriptImport key="url" mode="url" onCreate={openScript} />
          )}
          {script && route.page === 'script' && !sectionId && <ScriptOverview key={script.id} script={script} onUpdate={updateScript} />}
          {script && route.page === 'history' && <PracticeHistory key={`${script.id}:history`} script={script} onUpdate={updateScript} sectionId={route.sectionId} tab={route.tab} unmemorized={route.unmemorized} />}
          {script && section && (
            <Practice key={`${script.id}:${section.id}`} script={script} section={section} onUpdate={updateScript} compact={compact} />
          )}
        </div>
        {script && compact && <Drawer opened={navigationOpen} onClose={() => setNavigationOpen(false)}
          id="section-navigation-drawer" title="台本ナビゲーション" position="left" size="min(340px, 100vw)"
          classNames={{ content: 'section-navigation-drawer', header: 'section-navigation-drawer-header', body: 'section-navigation-drawer-body' }}
          closeButtonProps={{ 'aria-label': '台本ナビゲーションを閉じる' }} transitionProps={{ duration: 0 }}>
          <ScriptNavigation script={script} sectionId={sectionId} historyActive={route.page === 'history'} showHeading={false} onNavigate={() => setNavigationOpen(false)} />
        </Drawer>}
        <p className="visually-hidden" role="status" aria-live="polite">{deletionStatus}</p>
        <Modal opened={!!deletionTarget && route.page === 'library'} onClose={closeDeletion} title="台本を削除"
          returnFocus={false} closeOnEscape={!deleting} closeOnClickOutside={false} withCloseButton={!deleting}
          closeButtonProps={{ 'aria-label': '閉じる' }} transitionProps={{ duration: 0 }}>
          <div className="delete-script-confirmation">
            <p className="delete-script-title">{deletionTarget?.title}</p>
            <p>台本に含まれる音声・録音・学習記録も削除します。元に戻せません。</p>
            {deletionError && <p className="error" role="alert">{deletionError}</p>}
            <div className="actions decision-actions">
              <button type="button" data-autofocus disabled={deleting} onClick={closeDeletion}>キャンセル</button>
              <button className="danger" type="button" disabled={deleting} onClick={() => void confirmDeletion()}>
                {deleting ? '削除中…' : '削除'}
              </button>
            </div>
          </div>
        </Modal>
    </main>
  )
}
