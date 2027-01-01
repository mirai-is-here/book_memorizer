type Route =
  | { page: 'library' | 'new' | 'import' | 'import-url' | 'missing' }
  | { page: 'script'; scriptId: string; sectionId?: string }
  | { page: 'history'; scriptId: string; sectionId?: string; tab: 'history' | 'status'; unmemorized: boolean }

export function readRoute(): Route {
  if (new URLSearchParams(window.location.search).has('import')) return { page: 'import-url' }
  const hash = window.location.hash
  if (!hash || hash === '#/') return { page: 'library' }
  if (hash === '#/new') return { page: 'new' }
  if (hash === '#/import' || hash === '#/new/import') return { page: 'import' }
  if (hash === '#/import-url') return { page: 'import-url' }

  const historyMatch = hash.match(/^#\/scripts\/([^/?]+)\/history(?:\?([^#]*))?$/)
  if (historyMatch) {
    try {
      const params = new URLSearchParams(historyMatch[2] ?? '')
      const tab = params.get('tab') === 'status' ? 'status' : 'history'
      return {
        page: 'history',
        scriptId: decodeURIComponent(historyMatch[1]),
        sectionId: params.has('section') ? params.get('section') ?? undefined : undefined,
        tab,
        unmemorized: params.get('unmemorized') === '1',
      }
    } catch {
      return { page: 'missing' }
    }
  }

  const match = hash.match(/^#\/scripts\/([^/]+)(?:\/sections\/([^/]+))?$/)
  if (match) {
    try {
      return {
        page: 'script',
        scriptId: decodeURIComponent(match[1]),
        sectionId: match[2] ? decodeURIComponent(match[2]) : undefined,
      }
    } catch {
      return { page: 'missing' }
    }
  }
  return { page: 'missing' }
}

export function scriptHref(scriptId: string, sectionId?: string): string {
  const scriptPath = `#/scripts/${encodeURIComponent(scriptId)}`
  return sectionId ? `${scriptPath}/sections/${encodeURIComponent(sectionId)}` : scriptPath
}

export function historyHref(scriptId: string, sectionId?: string, tab: 'history' | 'status' = 'history', unmemorized = false): string {
  const params = new URLSearchParams()
  if (sectionId) params.set('section', sectionId)
  if (tab !== 'history') params.set('tab', tab)
  if (unmemorized) params.set('unmemorized', '1')
  const query = params.toString()
  return `#/scripts/${encodeURIComponent(scriptId)}/history${query ? `?${query}` : ''}`
}
