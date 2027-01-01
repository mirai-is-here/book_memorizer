import { useId } from 'react'
import { IconCheck } from '@tabler/icons-react'
import type { Script } from './library'
import { historyHref, scriptHref } from './routes'

export function ScriptNavigation({ script, sectionId, historyActive = false, onNavigate, showHeading = true }: {
  script: Script; sectionId?: string; historyActive?: boolean; onNavigate?: () => void; showHeading?: boolean
}) {
  const sectionsTitle = useId()
  const memorized = script.sections.filter((section) => section.memorized).length
  return <>
    <nav aria-label="台本" onClick={(event) => { if ((event.target as Element).closest('a')) onNavigate?.() }}>
      <ul className="script-list">
        <li><a href="#/">← 台本一覧</a></li>
        <li><a href={scriptHref(script.id)} aria-current={!sectionId && !historyActive ? 'page' : undefined}>
          <span>台本概要</span>
          <strong>{script.title}</strong>
          <progress className="script-progress" aria-label="覚えたセクション"
            aria-valuetext={`${memorized} / ${script.sections.length}`}
            value={memorized} max={Math.max(1, script.sections.length)} />
        </a></li>
        <li><a href={historyHref(script.id)} aria-current={historyActive ? 'page' : undefined}>練習履歴</a></li>
      </ul>
    </nav>
    <nav aria-label={showHeading ? undefined : 'セクション一覧'} aria-labelledby={showHeading ? sectionsTitle : undefined}
      className="section-nav" onClick={(event) => { if ((event.target as Element).closest('a')) onNavigate?.() }}>
      {showHeading && <h2 id={sectionsTitle}>セクション一覧</h2>}
      <ul className="script-list">
        {script.sections.map((section) => <li key={section.id}>
          <a href={scriptHref(script.id, section.id)} aria-current={section.id === sectionId ? 'page' : undefined}>
            <span className="section-link-title">
              <span className={section.memorized ? 'memorized-status is-memorized' : 'memorized-status'}
                role="img" aria-label={section.memorized ? '覚えた' : 'まだ覚えていない'}>
                <IconCheck aria-hidden="true" stroke={section.memorized ? 3 : 1.5} />
              </span><strong>{section.title}</strong>
            </span>
          </a>
        </li>)}
      </ul>
    </nav>
  </>
}
