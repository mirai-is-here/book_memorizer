import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'

test('the Pages entry point references its built JavaScript under /book_memorizer/', async () => {
  const dist = new URL('../dist/', import.meta.url)
  const html = await readFile(new URL('index.html', dist), 'utf8')

  assert.match(html, /<div id="root"><\/div>/)
  const script = html.match(/<script\b[^>]*\bsrc="\/book_memorizer\/(assets\/[^"/]+\.js)"/)
  assert.ok(script, 'Expected a script URL under /book_memorizer/assets/')

  const bundle = await readFile(new URL(script[1], dist), 'utf8')
  assert.ok(bundle.length > 0, 'Expected a non-empty JavaScript bundle')
})

test('the Pages artifacts exclude the development sample and its button', async () => {
  const dist = new URL('../dist/', import.meta.url)
  const sample = await readFile(new URL('../src/samples/until-the-rain-stops.txt', import.meta.url), 'utf8')
  const layoutSample = await readFile(new URL('../src/samples/layout-stress-test.md', import.meta.url), 'utf8')
  const sampleOpening = sample.split(/\r?\n/).find((line) => line.startsWith('（'))
  const layoutSampleMarker = '海辺の記録館で夜番を続ける編集主任・桐生紗也香'
  assert.ok(sampleOpening)
  assert.ok(layoutSample.includes(layoutSampleMarker))

  const entries = await readdir(dist, { recursive: true, withFileTypes: true })
  for (const entry of entries.filter((item) => item.isFile())) {
    const artifact = await readFile(join(entry.parentPath, entry.name), 'utf8')
    assert.ok(!artifact.includes(sampleOpening), `Sample text leaked into ${entry.name}`)
    assert.ok(!artifact.includes('サンプル台本を開く'), `Sample button leaked into ${entry.name}`)
    assert.ok(!artifact.includes(layoutSampleMarker), `Layout sample text leaked into ${entry.name}`)
    assert.ok(!artifact.includes('長文表示確認用台本を開く'), `Layout sample button leaked into ${entry.name}`)
  }
})

test('the repository-only URL import fixture is excluded from production Pages artifacts', async () => {
  const source = await readFile(new URL('../examples/url-import/public-url-demo.md', import.meta.url), 'utf8')
  const marker = '公開URLテスト・星のポスト'
  assert.ok(source.includes(marker))
  const entries = await readdir(new URL('../dist/', import.meta.url), { recursive: true, withFileTypes: true })
  for (const entry of entries.filter((item) => item.isFile())) {
    assert.notEqual(entry.name, 'public-url-demo.md')
    assert.ok(!(await readFile(join(entry.parentPath, entry.name), 'utf8')).includes(marker), `URL fixture leaked into ${entry.name}`)
  }
})
