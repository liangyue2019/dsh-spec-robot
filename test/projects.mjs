import assert from 'node:assert/strict'
import test from 'node:test'
import { resolve } from 'node:path'
import { RequestError } from '../bots.js'
import { projectHandler, projectView, validateSource, withProjects } from '../projects.js'

const localPath = resolve('fixture repo')
const repoUrl = 'https://example.org/team/app.git'
const legacy = { enabled: true, repoUrl: localPath, baseBranch: 'stable', deployRef: 'latest-tag', maxConcurrent: 2 }

function fixture() {
  let board = withProjects({ issues: [{ id: 1 }] })
  const global = { ...legacy }
  const handler = projectHandler({ loadBoard: () => structuredClone(board), saveBoard: next => { board = next },
    instances: new Map(), botStore: { start() {}, available: () => true }, getAutoFix: () => global })
  async function call(body, expected = 200) {
    let status, data
    await handler({ method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' },
      async *[Symbol.asyncIterator]() { yield JSON.stringify(body) },
    }, { writeHead(code) { status = code }, end(value) { data = JSON.parse(value) } })
    assert.equal(status, expected, data.error)
    if (expected !== 200) assert.ok(data.error)
    return data
  }
  return { global, call, read: () => structuredClone(board) }
}

test('仅默认项目投影旧仓库，不落库、不扩散本机字段；显式保存后不再继承', async () => {
  const { call, global, read } = fixture()
  const { projects: [first, second] } = await call({ action: 'create', name: '小程序' })
  assert.equal(first.inherited, true)
  assert.equal(first.ready, true)
  assert.equal(first.autoFix.repoUrl, localPath)
  assert.equal(first.autoFix.deployRef, 'latest-tag')
  assert.equal(first.autoFix.maxConcurrent, undefined)
  assert.equal(read().projects[0].autoFix, undefined)
  assert.equal(second.inherited, false)
  assert.equal(second.ready, false)
  assert.equal(second.autoFix.repoUrl, '')
  assert.equal(second.autoFix.deployRef, 'latest-commit')
  assert.equal(second.autoFix.testTimeoutSec, 600)
  const next = await call({ action: 'edit', id: 'default', name: '已有系统', autoFix: { enabled: false } })
  assert.equal(next.projects[0].inherited, false)
  global.repoUrl = repoUrl
  assert.equal((await call()).projects[0].autoFix.repoUrl, '')
  assert.deepEqual(read().issues, [{ id: 1, projectId: 'default' }])
})

test('编辑、重读、旧改名、归档和总开关均不串用或覆盖项目策略', async () => {
  const { call, global, read } = fixture()
  const autoFix = { enabled: true, repoUrl, localPath, baseBranch: 'release/mobile', deployRef: 'tag-pattern',
    tagPattern: '^rel-', autoAnalyze: 'high-bug', sddMode: 'on', testCommand: 'pnpm test', testTimeoutSec: 3600, prMode: 'gh' }
  const { projects: [, project] } = await call({ action: 'create', name: '后台', key: ' b2-b ', description: '管理',
    autoFix: { ...autoFix, mirrorDir: 'ignored', maxConcurrent: 100 } })
  assert.equal(project.key, 'B2-B')
  assert.equal(project.ready, true)
  assert.deepEqual(project.autoFix, autoFix)
  assert.deepEqual(read().projects[1].autoFix, autoFix)
  const id = project.id
  await call({ action: 'edit', id, name: '后台', key: 'B2-B', description: '管理系统', autoFix })
  await call({ action: 'rename', id, name: '后台2' })
  assert.deepEqual((await call()).projects[1], { ...project, name: '后台2', description: '管理系统' })
  global.enabled = false
  const paused = await call()
  assert.equal(paused.enabled, false)
  assert.equal(paused.projects[1].ready, false)
  assert.equal(paused.projects[1].autoFix.enabled, true)
  global.enabled = true
  assert.equal((await call({ action: 'archive', id })).projects[1].ready, false)
  assert.equal((await call({ action: 'restore', id })).projects[1].ready, true)
})

test('无效标识、说明、策略均返回明确错误且不写入', async () => {
  const { call, read } = fixture()
  await call({ action: 'create', name: 'A', key: 'A_01' })
  const before = read()
  const invalid = [{ key: 'a_01' }, { key: '1x' }, { key: 'A'.repeat(25) }, { description: 'x'.repeat(501) },
    { autoFix: null }, ...[{ enabled: true }, { enabled: 'false' }, { testTimeoutSec: 0 }, { testTimeoutSec: 3601 },
      { testTimeoutSec: 1.5 }, { testTimeoutSec: '123' }, { sddMode: 'enabled' }, { autoAnalyze: true },
      { prMode: 'other' }, { repoUrl: localPath }, { testCommand: {} }].map(autoFix => ({ autoFix }))]
  for (const fields of invalid) await call({ action: 'create', name: 'B', ...fields }, 400)
  assert.deepEqual(read(), before)
})

test('检测与保存共用仓库、分支和部署校验；不显示旧库中的凭据地址', () => {
  for (const remote of [repoUrl, 'git@example.org:team/repo.git', 'ssh://git@example.org:2222/team/repo.git']) {
    assert.equal(validateSource({ repoUrl: remote }).repoUrl, remote)
  }
  assert.equal(validateSource({ localPath }).localPath, localPath)
  const board = withProjects({ issues: [] })
  for (const remote of ['http://example.org/app', 'https://user@example.org/path', 'ssh://git:invalid@example.org/repo',
    'file:///local', 'https://example.org/app?private=1', 'ext::unsupported', 'git@example.org:']) {
    assert.throws(() => validateSource({ repoUrl: remote }), RequestError)
    const [p] = projectView(board, { ...legacy, repoUrl: remote }).projects
    assert.equal(p.ready, false)
    assert.equal(p.autoFix.repoUrl, '')
    assert.equal(p.autoFix.enabled, false)
  }
  for (const source of [null, {}, { localPath: 'relative' }, { repoUrl, localPath: '.' }, { repoUrl, deployRef: 'invalid' },
    { repoUrl, deployRef: 'tag-pattern', tagPattern: '[' }, { repoUrl, deployRef: 'tag-pattern' }]) {
    assert.throws(() => validateSource(source), RequestError)
  }
  for (const baseBranch of ['-option', 'a..b', 'branch@{1}', 'bad name', 'a.lock/x', '/a', 'x:', 'main.', 'HEAD']) {
    assert.throws(() => validateSource({ repoUrl, baseBranch }), RequestError)
  }
})
