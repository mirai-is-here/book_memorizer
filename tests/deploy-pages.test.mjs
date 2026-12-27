import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spawnSync, spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, existsSync, symlinkSync, readlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

const publisher = resolve(dirname(fileURLToPath(import.meta.url)), '../scripts/deploy-pages.sh')
const realGit = spawnSync('which', ['git'], { encoding: 'utf8' }).stdout.trim()
function git(cwd, ...args) {
  const result = spawnSync(realGit, args, { cwd, encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  return result.stdout.trim()
}
function file(path, text, executable = false) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text, { mode: executable ? 0o755 : 0o644 })
}
function metadata(path) {
  const result = []
  function walk(dir, prefix = '') {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const name = prefix + entry.name
      if (entry.isDirectory()) walk(join(dir, entry.name), name + '/')
      else result.push([name, createHash('sha256').update(readFileSync(join(dir, entry.name))).digest('hex')])
    }
  }
  walk(path)
  return result
}
function fixture(t, { branch = 'feature/ui-v2', masterAhead, conflict = false, collision = false } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'book-memorizer-publisher-test-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const seed = join(root, 'seed'), work = join(root, 'work'), origin = join(root, 'origin.git'), bin = join(root, 'bin')
  mkdirSync(seed); mkdirSync(bin); mkdirSync(join(root, 'builds'))
  git(seed, 'init', '--quiet', '--initial-branch=master')
  for (const [key, value] of [['user.name', 'Fixture Author'], ['user.email', 'fixture@example.invalid'], ['commit.gpgsign', 'false']]) git(seed, 'config', key, value)
  file(join(seed, 'tracked.txt'), 'base\n')
  file(join(seed, '.nvmrc'), '24\n')
  file(join(seed, '.gitignore'), 'node_modules/\ndist/\n')
  file(join(seed, '.github/workflows/pages.yml'), 'name: fixture\non: [push]\n')
  file(join(seed, 'package.json'), '{"name":"fixture","version":"1.0.0"}\n')
  file(join(seed, 'package-lock.json'), '{"name":"fixture","lockfileVersion":3,"packages":{}}\n')
  git(seed, 'add', '--all'); git(seed, 'commit', '--quiet', '-m', 'fixture base')
  git(seed, 'branch', 'feature/ui-v2'); git(seed, 'branch', 'snapshot/ui-v1')
  const base = git(seed, 'rev-parse', 'HEAD')
  git(root, 'clone', '--quiet', '--bare', seed, origin)
  git(root, 'clone', '--quiet', origin, work)
  for (const [key, value] of [['user.name', 'Fixture Author'], ['user.email', 'fixture@example.invalid'], ['commit.gpgsign', 'false']]) git(work, 'config', key, value)
  if (branch !== 'master') git(work, 'switch', '--quiet', '--track', 'origin/feature/ui-v2')
  if (masterAhead || conflict || collision) {
    const path = conflict ? 'tracked.txt' : collision ? 'collision.txt' : 'published.md'
    file(join(seed, path), conflict ? 'remote conflicting line\n' : 'published specification\n')
    git(seed, 'add', '--all'); git(seed, 'commit', '--quiet', '-m', 'remote publication')
    git(root, '--git-dir', origin, 'fetch', '--quiet', seed, 'master:refs/heads/master')
  }
  file(join(bin, 'git'), `#!/usr/bin/env bash
printf '%q ' "$@" >> "$TEST_ROOT/git.log"; printf '\\n' >> "$TEST_ROOT/git.log"
if [[ "$1" == remote && "$2" == get-url ]]; then
  if [[ "$*" == *--push* && "\${TEST_BAD_PUSH_URL:-0}" == 1 ]]; then echo https://github.com/fixture/other.git; else echo https://github.com/fixture/book_memorizer.git; fi
  exit 0
fi
if [[ "$1" == push ]]; then
  printf '%q ' "$@" >> "$TEST_ROOT/push.log"; printf '\\n' >> "$TEST_ROOT/push.log"
  [[ "$*" != *--force* ]] || exit 88
  [[ "\${TEST_FAIL_PUSH:-0}" != 1 ]] || exit 8
  exit 0
fi
if [[ "$1" == ls-remote ]]; then
  count=0; [[ ! -f "$TEST_ROOT/read-count" ]] || read -r count < "$TEST_ROOT/read-count"
  count=$((count+1)); echo "$count" > "$TEST_ROOT/read-count"
  "$TEST_GIT" "$@" || exit $?
  if (( \${TEST_REMOTE_RACE_AT:-0} > 0 && count >= \${TEST_REMOTE_RACE_AT:-0} )); then printf '1111111111111111111111111111111111111111\\trefs/heads/concurrent-change\\n'; fi
  exit 0
fi
exec "$TEST_GIT" "$@"
`, true)
  file(join(bin, 'npm'), `#!/usr/bin/env bash
printf '%s|%s\\n' "$PWD" "$*" >> "$TEST_ROOT/npm.log"
[[ "$PWD" != "$TEST_WORK" ]] || exit 90
[[ -z "\${TEST_FORBID_FILE:-}" || ! -e "$TEST_FORBID_FILE" ]] || exit 6
[[ -z "\${TEST_REQUIRE_FILE:-}" || -e "$TEST_REQUIRE_FILE" ]] || exit 6
[[ "$*" != 'run build' || "\${TEST_FAIL_BUILD:-0}" != 1 ]] || exit 7
`, true)
  file(join(bin, 'gh'), `#!/usr/bin/env bash
printf '%q ' "$@" >> "$TEST_ROOT/gh.log"; printf '\\n' >> "$TEST_ROOT/gh.log"
case "$1 $2" in
  'auth status') exit 0;;
  'run list') if [[ "$*" == *databaseId* ]]; then [[ "\${TEST_NO_RUN:-0}" == 1 ]] || echo 123; else echo 'completed success fixture https://github.com/fixture/book_memorizer/actions/runs/123'; fi;;
  'run watch') [[ "\${TEST_FAIL_DEPLOY:-0}" != 1 ]] || exit 9;;
  'run view') if [[ "$*" == *jobs* ]]; then echo "\${TEST_DEPLOY_RESULT:-success}"; else echo https://github.com/fixture/book_memorizer/actions/runs/123; fi;;
  'api '*) echo https://fixture.github.io/book_memorizer/;;
  *) exit 97;;
esac
`, true)
  file(join(bin, 'sleep'), '#!/usr/bin/env bash\nexit 0\n', true)
  const env = { ...process.env, PATH: bin + ':' + process.env.PATH, TEST_ROOT: root, TEST_WORK: work, TEST_GIT: realGit, TMPDIR: join(root, 'builds') }
  return {
    root, seed, work, origin, base, branch, env,
    run(input = '', extra = {}, args = []) {
      return spawnSync('bash', [publisher, ...args], { cwd: work, env: { ...env, ...extra }, input, encoding: 'utf8', timeout: 20000 })
    },
    log(name) { return existsSync(join(root, name + '.log')) ? readFileSync(join(root, name + '.log'), 'utf8') : '' },
  }
}
function changed(f) { file(join(f.work, 'tracked.txt'), 'local change\n') }
function success(result) { assert.equal(result.status, 0, result.stdout + '\n' + result.stderr) }
function failed(result) { assert.notEqual(result.status, 0, result.stdout + '\n' + result.stderr) }

test('status and a cancelled confirmation do not change the index, refs, objects or worktree', (t) => {
  const f = fixture(t); changed(f); file(join(f.work, 'new.txt'), 'new content\n')
  const before = metadata(join(f.work, '.git'))
  success(f.run('', {}, ['--status']))
  assert.deepEqual(metadata(join(f.work, '.git')), before)
  success(f.run('INCLUDE\nmessage\nCANCEL\n'))
  assert.deepEqual(metadata(join(f.work, '.git')), before)
  assert.equal(f.log('push'), ''); assert.equal(f.log('npm'), '')
  assert.doesNotMatch(f.log('git'), /^(fetch|add|commit|merge|push) /m)
  assert.equal(readFileSync(join(f.work, 'tracked.txt'), 'utf8'), 'local change\n')
})

test('includes only explicitly approved untracked files and merges a published master without any real push', (t) => {
  const f = fixture(t, { masterAhead: true }); changed(f)
  const literal = 'literal $(touch forbidden).txt'
  file(join(f.work, literal), 'approved\n'); file(join(f.work, 'published.md'), 'published specification\n')
  const remoteBefore = git(f.root, '--git-dir', f.origin, 'rev-parse', 'master')
  const result = f.run('INCLUDE\nrelease $(touch forbidden-message)\nDEPLOY feature/ui-v2\n', { TEST_REQUIRE_FILE: literal })
  success(result)
  assert.equal(git(f.work, 'branch', '--show-current'), 'feature/ui-v2')
  assert.equal(git(f.work, 'rev-parse', 'HEAD'), git(f.work, 'rev-parse', 'master'))
  assert.equal(git(f.root, '--git-dir', f.origin, 'rev-parse', 'master'), remoteBefore)
  assert.equal(readFileSync(join(f.work, 'published.md'), 'utf8'), 'published specification\n')
  assert.equal(existsSync(join(f.work, 'forbidden')), false); assert.equal(existsSync(join(f.work, 'forbidden-message')), false)
  assert.equal(git(f.work, 'status', '--porcelain'), '')
  assert.match(f.log('push'), /^push --atomic origin /m)
  assert.match(f.log('push'), /refs\/heads\/feature\/ui-v2/); assert.match(f.log('push'), /refs\/heads\/master/)
  assert.doesNotMatch(f.log('push'), /--force|\+refs/)
  assert.equal(f.log('npm').trim().split('\n').length, 5)
  assert.match(f.log('gh'), /run watch/)
  assert.deepEqual(readdirSync(join(f.root, 'builds')), [])
  assert.equal(git(f.root, '--git-dir', f.origin, 'rev-parse', 'snapshot/ui-v1'), f.base)
})

test('excluded untracked material stays untouched and cannot accidentally participate in the validated build', (t) => {
  const f = fixture(t); changed(f); file(join(f.work, 'private-draft.txt'), 'do not publish\n')
  success(f.run('\ntracked changes\nDEPLOY feature/ui-v2\n', { TEST_FORBID_FILE: 'private-draft.txt' }))
  assert.equal(readFileSync(join(f.work, 'private-draft.txt'), 'utf8'), 'do not publish\n')
  assert.throws(() => git(f.work, 'cat-file', '-e', 'HEAD:private-draft.txt'))
  assert.equal(git(f.work, 'status', '--porcelain'), '?? private-draft.txt')
})

test('master itself can be committed and published without pushing another branch', (t) => {
  const f = fixture(t, { branch: 'master' }); changed(f)
  success(f.run('master change\nDEPLOY master\n'))
  assert.equal(git(f.work, 'branch', '--show-current'), 'master')
  assert.match(f.log('push'), /refs\/heads\/master/)
  assert.doesNotMatch(f.log('push'), /refs\/heads\/feature/)
})

test('a merge conflict stops and retains the user commit and conflict without publishing', (t) => {
  const f = fixture(t, { conflict: true }); changed(f)
  failed(f.run('local change\nDEPLOY feature/ui-v2\n'))
  assert.equal(f.log('push'), ''); assert.equal(f.log('npm'), '')
  assert.notEqual(git(f.work, 'rev-parse', 'HEAD'), f.base)
  assert.ok(existsSync(join(f.work, '.git/MERGE_HEAD')))
  assert.match(readFileSync(join(f.work, 'tracked.txt'), 'utf8'), /<<<<<<< HEAD/)
  assert.equal(git(f.work, 'show', 'HEAD:tracked.txt'), 'local change')
  assert.doesNotMatch(f.log('git'), /^(reset|stash) /m)
})

test('an excluded untracked file is not overwritten when remote master contains that path', (t) => {
  const f = fixture(t, { collision: true }); changed(f); file(join(f.work, 'collision.txt'), 'keep this draft\n')
  failed(f.run('\nlocal change\nDEPLOY feature/ui-v2\n'))
  assert.equal(f.log('push'), '')
  assert.equal(readFileSync(join(f.work, 'collision.txt'), 'utf8'), 'keep this draft\n')
})

test('a failed production build keeps the committed source and original branch, without advancing master', (t) => {
  const f = fixture(t); changed(f)
  failed(f.run('failing check\nDEPLOY feature/ui-v2\n', { TEST_FAIL_BUILD: '1' }))
  assert.equal(f.log('push'), '')
  assert.equal(git(f.work, 'branch', '--show-current'), 'feature/ui-v2')
  assert.equal(git(f.work, 'rev-parse', 'master'), f.base)
  assert.notEqual(git(f.work, 'rev-parse', 'HEAD'), f.base)
  assert.deepEqual(readdirSync(join(f.root, 'builds')), [])
})

test('a remote change during validation stops before any push', (t) => {
  const f = fixture(t); changed(f)
  const result = f.run('remote race\nDEPLOY feature/ui-v2\n', { TEST_REMOTE_RACE_AT: '3' })
  failed(result); assert.match(result.stderr, /リモートが変わりました/)
  assert.equal(f.log('push'), ''); assert.equal(git(f.work, 'rev-parse', 'master'), f.base)
})

test('sensitive paths and recognizable secret material stop before confirmation or repository writes', (t) => {
  for (const [name, content] of [['.env', 'SAFE_PLACEHOLDER\n'], ['key-material.txt', '-----BEGIN ' + 'RSA PRIVATE KEY-----\nfictional\n']]) {
    const f = fixture(t); file(join(f.work, name), content)
    const before = metadata(join(f.work, '.git'))
    const result = f.run('INCLUDE\nmessage\nDEPLOY feature/ui-v2\n')
    failed(result); assert.match(result.stderr, /機密情報/)
    assert.deepEqual(metadata(join(f.work, '.git')), before)
    assert.equal(f.log('push'), ''); assert.equal(f.log('npm'), '')
  }
})

test('snapshot branches and detached HEAD are refused without changing their history', (t) => {
  const f = fixture(t)
  git(f.work, 'switch', '--quiet', '-c', 'snapshot/check')
  const before = metadata(join(f.work, '.git'))
  failed(f.run('DEPLOY snapshot/check\n')); assert.deepEqual(metadata(join(f.work, '.git')), before)
  git(f.work, 'switch', '--quiet', '--detach', f.base)
  failed(f.run('')); assert.equal(f.log('push'), '')
})

test('a deploy failure is reported after the single normal push and does not undo or retry commits', (t) => {
  for (const options of [{ TEST_FAIL_DEPLOY: '1' }, { TEST_DEPLOY_RESULT: 'skipped' }]) {
    const f = fixture(t); changed(f)
    const result = f.run('deploy failure\nDEPLOY feature/ui-v2\n', options)
    failed(result); assert.match(result.stderr, /push は完了/)
    assert.equal(f.log('push').trim().split('\n').length, 1)
    assert.doesNotMatch(result.stdout, /Pages 公開成功/)
    assert.equal(git(f.work, 'branch', '--show-current'), 'feature/ui-v2')
  }
})

test('an excluded dangling symlink stays untouched; publishing a symlink requires manual review', (t) => {
  const f = fixture(t); changed(f)
  symlinkSync('missing-private-material', join(f.work, 'draft-link'))
  const before = metadata(join(f.work, '.git'))
  failed(f.run('INCLUDE\nmessage\nDEPLOY feature/ui-v2\n'))
  assert.deepEqual(metadata(join(f.work, '.git')), before)
  success(f.run('\ntracked changes\nDEPLOY feature/ui-v2\n', { TEST_FORBID_FILE: 'draft-link' }))
  assert.equal(readlinkSync(join(f.work, 'draft-link')), 'missing-private-material')
})

test('different fetch/push destinations are refused before prompting or repository writes', (t) => {
  const f = fixture(t); changed(f)
  const before = metadata(join(f.work, '.git'))
  const result = f.run('', { TEST_BAD_PUSH_URL: '1' })
  failed(result); assert.match(result.stderr, /fetch\/push 先の相違/)
  assert.deepEqual(metadata(join(f.work, '.git')), before)
  assert.equal(f.log('push'), ''); assert.equal(f.log('npm'), '')
})

test('an included nested Git checkout stops before committing or publishing a gitlink', (t) => {
  const f = fixture(t); changed(f)
  const nested = join(f.work, 'nested')
  git(f.work, 'clone', '--quiet', f.origin, nested)
  const result = f.run('INCLUDE\nchanges\nDEPLOY feature/ui-v2\n')
  failed(result); assert.match(result.stderr, /入れ子の Git/)
  assert.equal(git(f.work, 'rev-parse', 'HEAD'), f.base)
  assert.equal(f.log('push'), ''); assert.equal(f.log('npm'), '')
  assert.ok(existsSync(join(nested, '.git')))
})

test('local master commits not present in the candidate are preserved and require manual integration', (t) => {
  const f = fixture(t)
  git(f.work, 'switch', '--quiet', 'master'); file(join(f.work, 'master-local.txt'), 'local master work\n')
  git(f.work, 'add', '--all'); git(f.work, 'commit', '--quiet', '-m', 'local master work')
  const master = git(f.work, 'rev-parse', 'master')
  git(f.work, 'switch', '--quiet', 'feature/ui-v2'); changed(f)
  const result = f.run('feature change\nDEPLOY feature/ui-v2\n')
  failed(result); assert.match(result.stderr, /local master に未統合/)
  assert.equal(git(f.work, 'rev-parse', 'master'), master); assert.equal(f.log('push'), '')
})

test('an already-published clean tree makes no empty commit or push', (t) => {
  const f = fixture(t)
  success(f.run('DEPLOY feature/ui-v2\n'))
  assert.equal(git(f.work, 'rev-parse', 'HEAD'), f.base)
  assert.equal(f.log('push'), '')
  assert.match(f.log('gh'), /run watch/)
})

test('files edited while the confirmation prompt is open cause a read-only refusal', async (t) => {
  const f = fixture(t); changed(f)
  const before = metadata(join(f.work, '.git'))
  const result = await new Promise((resolveResult, reject) => {
    const child = spawn('bash', [publisher], { cwd: f.work, env: f.env, stdio: ['pipe', 'pipe', 'pipe'] })
    let stdout = '', stderr = '', changedAtPrompt = false
    const timer = setTimeout(() => { child.kill(); reject(new Error('prompt timeout')) }, 10000)
    child.stdout.on('data', (data) => {
      stdout += data
      if (!changedAtPrompt && stdout.includes('決行する場合だけ')) {
        changedAtPrompt = true
        file(join(f.work, 'tracked.txt'), 'changed after review\n')
        child.stdin.end('DEPLOY feature/ui-v2\n')
      }
    })
    child.stderr.on('data', data => { stderr += data })
    child.on('error', reject)
    child.on('close', status => { clearTimeout(timer); resolveResult({ status, stdout, stderr }) })
    child.stdin.write('message\n')
  })
  failed(result); assert.match(result.stderr, /確認中に作業状態/)
  assert.deepEqual(metadata(join(f.work, '.git')), before)
  assert.equal(f.log('push'), ''); assert.equal(f.log('npm'), '')
})
