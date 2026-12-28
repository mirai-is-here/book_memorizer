export function normalizeImportUrl(input: string): string {
  let url: URL
  try { url = new URL(input.trim()) } catch { throw new Error('公開されている Markdown の HTTP(S) URL を入力してください。') }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('認証情報を含まない HTTP(S) URL を入力してください。')
  }
  url.hash = ''
  return url.href
}

export function createImportShareUrl(input: string, applicationUrl: string): string {
  const url = new URL(applicationUrl)
  url.search = ''
  url.searchParams.set('import', normalizeImportUrl(input))
  url.hash = '/import-url'
  return url.href
}

export async function fetchScriptUrl(input: string, signal: AbortSignal, fetcher: typeof fetch = fetch) {
  const url = normalizeImportUrl(input)
  let response: Response
  try {
    response = await fetcher(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' })
  } catch (error) {
    if (signal.aborted) throw error
    throw new Error('URLを読み込めませんでした。公開URL、通信状態、配信元の CORS 設定を確認してください。')
  }
  if (!response.ok) throw new Error(`URLの読み込みに失敗しました（HTTP ${response.status}）。`)
  const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  if (type === 'text/html' || type === 'application/xhtml+xml') {
    throw new Error('HTMLページではなく、Markdown ファイルそのものの公開URLを指定してください。')
  }
  const maximumBytes = 5 * 1024 * 1024
  if (Number(response.headers.get('content-length')) > maximumBytes) throw new Error('Markdown は 5 MB 以下にしてください。')
  const bytes = await response.arrayBuffer()
  if (bytes.byteLength > maximumBytes) throw new Error('Markdown は 5 MB 以下にしてください。')
  let source: string
  try { source = new TextDecoder('utf-8', { fatal: true }).decode(bytes) }
  catch { throw new Error('URLの内容を UTF-8 の Markdown として読み込めませんでした。') }
  if (/^\s*(?:<!doctype\s+html\b|<html\b)/i.test(source)) {
    throw new Error('HTMLページではなく、Markdown ファイルそのものの公開URLを指定してください。')
  }
  return { name: url, source }
}
