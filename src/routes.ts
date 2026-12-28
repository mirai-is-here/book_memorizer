type Route =
  | { page: 'library' | 'new' | 'import' | 'import-url' | 'missing' }
  | { page: 'script'; scriptId: string; sectionId?: string }

export function readRoute(): Route {
  if (new URLSearchParams(window.location.search).has('import')) return { page: 'import-url' }
  const hash = window.location.hash
  if (!hash || hash === '#/') return { page: 'library' }
  if (hash === '#/new') return { page: 'new' }
  if (hash === '#/import' || hash === '#/new/import') return { page: 'import' }
  if (hash === '#/import-url') return { page: 'import-url' }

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
