import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { RequestError } from '../bots.js'
import { layoutPaths } from '../projectLayout.js'

function fixture(t) {
  const base = mkdtempSync(join(tmpdir(), 'spec-layout-'))
  t.after(() => {
    assert.equal(dirname(base), resolve(tmpdir()))
    rmSync(base, { recursive: true, force: true, maxRetries: 3 })
  })
  const store = join(base, 'issues.json'), fallback = join(base, 'autofix')
  const policy = { projectId: 'demo', localPath: join(base, 'source'), repoUrl: '', codePath: join(base, 'output'), layoutVersion: 2 }
  const paths = (changes, ...flags) => layoutPaths({ ...policy, ...changes }, store, fallback, ...flags)
  return { store, fallback, policy, paths, marker: join(policy.codePath, '.dsh-spec-robot.json') }
}

test('024 旧版保持自定义和默认的缓存、问题副本地址，不写入归属标识', t => {
  const { store, fallback, policy, paths } = fixture(t)
  const key = JSON.stringify([store, policy.projectId, policy.repoUrl, policy.localPath])
  const id = createHash('sha256').update(key).digest('hex').slice(0, 32)
  for (const codePath of ['', policy.codePath]) {
    const root = codePath ? join(codePath, 'dsh-spec-robot') : fallback
    assert.deepEqual(paths({ layoutVersion: undefined, codePath }, true, true), {
      root, legacy: true, cache: join(root, 'repos', id), trees: join(root, 'worktrees', id),
      project: join(root, 'projects', id), environment: join(root, 'environments', id),
    })
    assert.equal(existsSync(root), false)
  }
})

test('024 指定根无需嵌套；保存只读，初始化可复核，后续阶段不可补建标识', t => {
  const { policy, paths, marker, store, fallback } = fixture(t)
  const root = policy.codePath
  const expected = { root, legacy: false, cache: join(root, 'repos'), trees: join(root, 'worktrees'),
    project: join(root, 'project'), environment: join(root, 'environment') }
  assert.deepEqual(paths(), expected)
  assert.throws(() => paths({}, true, true), RequestError)
  assert.equal(existsSync(root), false)
  mkdirSync(root)
  assert.deepEqual(paths({}, true), expected)
  const original = readFileSync(marker, 'utf8')
  assert.equal(JSON.parse(original).layoutVersion, 2)
  assert.equal(original.includes('source'), false)
  mkdirSync(expected.project)
  assert.deepEqual(paths({}, false, true), expected)
  assert.throws(() => paths({ projectId: 'other' }, true), RequestError)
  assert.throws(() => paths({ localPath: join(dirname(root), 'other') }, true), RequestError)
  assert.throws(() => layoutPaths(policy, store + '.other', fallback, true), RequestError)
  assert.throws(() => paths({ codePath: join(root, 'nested') }, true), RequestError)
  assert.equal(readFileSync(marker, 'utf8'), original)
  renameSync(marker, marker + '.backup')
  assert.throws(() => paths({}, false, true), RequestError)
  assert.throws(() => paths({}, true), RequestError)
  assert.equal(existsSync(marker), false)
})

test('024 默认根按来源、项目和问题库隔离', t => {
  const { paths, fallback, policy, store } = fixture(t)
  assert.throws(() => paths({ codePath: fallback }, true), RequestError)
  assert.throws(() => paths({ codePath: join(fallback, 'repos') }, true), RequestError)
  assert.equal(existsSync(fallback), false)
  const roots = [paths({ codePath: '' }, true), paths({ codePath: '', projectId: 'other' }),
    paths({ codePath: '', repoUrl: 'https://example.org/repo.git' }),
    layoutPaths({ ...policy, codePath: '' }, store + '.other', fallback)]
  assert.equal(new Set(roots.map(({ root }) => root)).size, 4)
  for (const { root } of roots) assert.equal(dirname(root), fallback)
})

test('024 拒绝本地源交叠、非空未知目录、损坏的标识与链接', t => {
  const { policy, paths, marker } = fixture(t)
  const root = policy.codePath
  assert.throws(() => paths({ localPath: join(root, 'source') }, true), RequestError)
  assert.throws(() => paths({ codePath: join(policy.localPath, 'output') }, true), RequestError)
  mkdirSync(root)
  mkdirSync(join(root, 'dsh-spec-robot'))
  assert.throws(() => paths({}, true), RequestError)
  assert.equal(existsSync(marker), false)
  writeFileSync(marker, '{')
  assert.throws(() => paths({}, true), RequestError)
  assert.equal(readFileSync(marker, 'utf8'), '{')
  const owned = paths({ codePath: root + '-owned' }, true)
  symlinkSync(root, owned.project, 'junction')
  assert.throws(() => paths({ codePath: owned.root }, false, true), RequestError)
  assert.throws(() => paths({ codePath: join(owned.project, 'new') }, true), RequestError)
  assert.equal(existsSync(join(root, 'new')), false)
})
