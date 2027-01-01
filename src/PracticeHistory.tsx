import { useState } from 'react'
import { IconCheck, IconTrash } from '@tabler/icons-react'
import { deletePracticeRecord, practiceDate, type Script } from './library'
import { historyHref, scriptHref } from './routes'
import './PracticeHistory.css'

type Props = { script: Script; onUpdate: (script: Script) => void; sectionId?: string; tab: 'history' | 'status'; unmemorized: boolean }

type Row = { id: string; sectionId: string; recordedAt: number; legacy?: boolean }

const exactPracticeDate = new Intl.DateTimeFormat('ja-JP', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })

function dayHeading(timestamp: number, now = new Date()) {
  const date = new Date(timestamp)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
  const difference = Math.round((today - day) / 86400000)
  if (difference === 0) return '今日'
  if (difference === 1) return '昨日'
  return new Intl.DateTimeFormat('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' }).format(date)
}

export function PracticeHistory({ script, onUpdate, sectionId, tab, unmemorized }: Props) {
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const sections = new Map(script.sections.map((section) => [section.id, section]))
  const rows: Row[] = script.sections.flatMap((section) => [
    ...(section.practiceHistory ?? []).map((record) => ({ id: record.id, sectionId: section.id, recordedAt: record.recordedAt })),
    ...(section.practiceBaseline?.practiceCount ? [{ id: `baseline-${section.id}`, sectionId: section.id,
      recordedAt: section.practiceBaseline.lastPracticedAt ?? 0, legacy: true }] : []),
  ]).filter((row) => !sectionId || row.sectionId === sectionId).sort((a, b) => b.recordedAt - a.recordedAt)

  function navigate(nextTab: 'history' | 'status', nextSection: string = sectionId ?? '', nextUnmemorized = unmemorized) {
    window.location.replace(historyHref(script.id, nextSection || undefined, nextTab, nextUnmemorized))
  }

  async function remove(row: Row) {
    const section = sections.get(row.sectionId)
    if (!section || row.legacy || busy) return
    const date = exactPracticeDate.format(row.recordedAt)
    if (!window.confirm(`「${section.title}」の ${date} の練習記録を削除しますか？`)) return
    setBusy(row.id); setError('')
    try { onUpdate(await deletePracticeRecord(script.id, section.id, row.id)) }
    catch { setError('練習記録を削除できませんでした。もう一度お試しください。') }
    finally { setBusy('') }
  }

  const statusSections = [...script.sections].filter((section) => !unmemorized || !section.memorized)
    .sort((a, b) => (a.practiceCount === 0 ? 0 : a.lastPracticedAt === null ? 1 : 2) - (b.practiceCount === 0 ? 0 : b.lastPracticedAt === null ? 1 : 2)
      || (a.lastPracticedAt ?? 0) - (b.lastPracticedAt ?? 0) || script.sections.indexOf(a) - script.sections.indexOf(b))
  const historyGroups = rows.reduce<{ heading: string; rows: Row[] }[]>((groups, row) => {
    const heading = row.legacy ? '履歴追加前の練習' : dayHeading(row.recordedAt)
    const latest = groups.at(-1)
    if (latest?.heading === heading) latest.rows.push(row)
    else groups.push({ heading, rows: [row] })
    return groups
  }, [])

  return <section className="panel practice-history page-scroll" aria-labelledby="practice-history-title" tabIndex={0}>
    <header className="page-heading practice-history-heading">
      <div><p className="muted">{script.title}</p><h2 id="practice-history-title">練習履歴</h2></div>
    </header>
    <div className="practice-history-tabs" role="group" aria-label="表示">
      <button type="button" aria-pressed={tab === 'history'} onClick={() => navigate('history')}>履歴</button>
      <button type="button" aria-pressed={tab === 'status'} onClick={() => navigate('status')}>練習状況</button>
    </div>
    {tab === 'history' ? <>
      <label className="practice-history-filter">セクション
        <select value={sectionId ?? ''} onChange={(event) => navigate('history', event.currentTarget.value)}>
          <option value="">すべてのセクション</option>
          {script.sections.map((section) => <option key={section.id} value={section.id}>{section.title}</option>)}
        </select>
      </label>
      {rows.length ? historyGroups.map((group) => <section className="practice-history-day" key={group.heading} aria-label={group.heading}>
        <h3>{group.heading}</h3><ul className="practice-history-list">{group.rows.map((row) => {
        const section = sections.get(row.sectionId)!
        return <li key={row.id} className="practice-history-row">
          <a href={scriptHref(script.id, section.id)}><strong>{section.title}</strong><span>{row.legacy ? `履歴追加前の練習 ${section.practiceBaseline?.practiceCount ?? 0} 回` : exactPracticeDate.format(row.recordedAt)}</span>
            {row.legacy && row.recordedAt > 0 && <span>既知の最終日時: {exactPracticeDate.format(row.recordedAt)}</span>}</a>
          {!row.legacy && <button type="button" className="practice-history-delete" aria-label={`${section.title} ${exactPracticeDate.format(row.recordedAt)} の記録を削除`}
            disabled={!!busy} onClick={() => void remove(row)}><IconTrash size={18} aria-hidden="true" /></button>}
        </li>
      })}</ul></section>) : <p className="practice-history-empty">練習履歴はまだありません</p>}
    </> : <>
      <label className="practice-history-check"><input type="checkbox" checked={unmemorized} onChange={(event) => navigate('status', '', event.currentTarget.checked)} />覚えていないセクションのみ</label>
      {statusSections.length ? <ul className="practice-history-list">{statusSections.map((section) => <li key={section.id} className="practice-history-row">
        <a href={scriptHref(script.id, section.id)}><strong>{section.title}</strong><span>{section.practiceCount === 0 ? '未練習' : `練習 ${section.practiceCount} 回`} ・ 前回 {section.lastPracticedAt === null ? 'なし' : practiceDate.format(section.lastPracticedAt)}</span>
          <span className={section.memorized ? 'practice-history-memorized' : ''}>{section.memorized && <IconCheck size={16} aria-hidden="true" />} {section.memorized ? '覚えた' : 'まだ覚えていない'}</span></a>
      </li>)}</ul>
      : <p className="practice-history-empty">該当するセクションはありません</p>}
    </>}
    {error && <p className="error" role="alert">{error}</p>}
  </section>
}
