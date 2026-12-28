import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { createImportShareUrl, fetchScriptUrl, normalizeImportUrl } from '../src/scriptUrlImport.ts'
import { parseScriptMarkdown } from '../src/scriptMarkdown.ts'
import { readRoute } from '../src/routes.ts'

test('URL validation permits only absolute HTTP(S) URLs without embedded credentials', () => {
  assert.equal(normalizeImportUrl(' https://example.org/a.md?q=1#part '), 'https://example.org/a.md?q=1')
  assert.equal(normalizeImportUrl('http://example.org/a.md'), 'http://example.org/a.md')
  for (const input of ['', '/a.md', 'file:///tmp/a.md', 'javascript:alert(1)', 'data:text/plain,x', 'https://user:pass@example.org/a.md']) {
    assert.throws(() => normalizeImportUrl(input))
  }
})

test('share links encode the full source URL and remove unrelated query and hash', () => {
  const source = 'https://example.org/台本.md?a=1&b=%23value'
  const shared = new URL(createImportShareUrl(source, 'https://example.org/book_memorizer/?old=1#/scripts/old'))
  assert.equal(shared.pathname, '/book_memorizer/')
  assert.equal(shared.searchParams.get('import'), normalizeImportUrl(source))
  assert.deepEqual([...shared.searchParams.keys()], ['import'])
  assert.equal(shared.hash, '#/import-url')
})

test('shared imports take precedence over any hash while ordinary URL routes remain available', () => {
  const previous = globalThis.window
  try {
    globalThis.window = { location: { search: '?import=https%3A%2F%2Fexample.org%2Fa.md', hash: '#/scripts/old' } }
    assert.deepEqual(readRoute(), { page: 'import-url' })
    window.location = { search: '', hash: '#/import-url' }
    assert.deepEqual(readRoute(), { page: 'import-url' })
    window.location.hash = '#/import'
    assert.deepEqual(readRoute(), { page: 'import' })
  } finally { globalThis.window = previous }
})

test('the repository test document fetches with no credentials/referrer and passes the existing parser', async () => {
  const source = await readFile(new URL('../examples/url-import/public-url-demo.md', import.meta.url), 'utf8')
  const rawUrl = 'https://raw.githubusercontent.com/mirai-is-here/book_memorizer/master/examples/url-import/public-url-demo.md'
  const shareUrl = createImportShareUrl(rawUrl, 'https://mirai-is-here.github.io/book_memorizer/')
  assert.equal(new URL(shareUrl).searchParams.get('import'), rawUrl)
  const controller = new AbortController()
  const result = await fetchScriptUrl(rawUrl, controller.signal, async (url, options) => {
    assert.equal(url, rawUrl)
    assert.equal(options.credentials, 'omit')
    assert.equal(options.referrerPolicy, 'no-referrer')
    assert.equal(options.signal, controller.signal)
    return new Response(source, { headers: { 'content-type': 'text/markdown; charset=utf-8' } })
  })
  const document = parseScriptMarkdown(result.source)
  assert.equal(document.title, '公開URLテスト・星のポスト')
  assert.equal(document.characters.length, 2)
  assert.equal(document.sections.length, 2)
  assert.ok(document.sections[0].entries.some((entry) => entry.reading))
})

test('HTTP, HTML, invalid UTF-8 and oversized responses cannot become a preview', async () => {
  for (const [response, message] of [
    [new Response('missing', { status: 404 }), /HTTP 404/],
    [new Response('anything', { headers: { 'content-type': 'text/html' } }), /HTML/],
    [new Response(' <!doctype html><html>login</html>'), /HTML/],
    [new Response(new Uint8Array([0xff, 0xfe])), /UTF-8/],
    [new Response('small', { headers: { 'content-length': String(6 * 1024 * 1024) } }), /5 MB/],
    [new Response('x'.repeat(5 * 1024 * 1024 + 1)), /5 MB/],
  ]) {
    await assert.rejects(fetchScriptUrl('https://example.org/test.md', new AbortController().signal, async () => response), message)
  }
})

test('network/CORS failures give actionable feedback and cancellation preserves abort errors', async () => {
  await assert.rejects(fetchScriptUrl('https://example.org/test.md', new AbortController().signal,
    async () => { throw new TypeError('Failed to fetch') }), /CORS/)
  const controller = new AbortController()
  controller.abort()
  const error = new DOMException('Aborted', 'AbortError')
  await assert.rejects(fetchScriptUrl('https://example.org/test.md', controller.signal,
    async () => { throw error }), (caught) => caught === error)
})
