import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { RequestError } from '../bots.js'
import * as routing from '../projects.js'
import { projectHandler, projectView, validateSource, withProjects } from '../projects.js'

const localPath = resolve('fixture repo')
const repoUrl = 'https://example.org/team/app.git'
const legacy = { enabled: true, repoUrl: localPath, baseBranch: 'stable', deployRef: 'latest-tag', maxConcurrent: 2 }

function fixture(issues = [{ id: 1 }], { projects = [], validateLayout } = {}) {
  let board = withProjects({ issues })
  board.projects.push(...projects)
  const instances = new Map([['qq', {}], ['wx', {}]])
  const global = { ...legacy }
  const handler = projectHandler({ loadBoard: () => withProjects(structuredClone(board)), saveBoard: next => { board = next },
    instances, botStore: { start() {}, available: () => true }, getAutoFix: () => global, validateLayout })
  async function call(body, expected = 200) {
    let status, data
    await handler({ method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' },
      async *[Symbol.asyncIterator]() { yield JSON.stringify(body) },
    }, { writeHead(code) { status = code }, end(value) { data = JSON.parse(value) } })
    assert.equal(status, expected, data.error)
    if (expected !== 200) assert.ok(data.error)
    return data
  }
  return { global, call, instances, read: () => structuredClone(board) }
}

const rule = (projectIds, defaultProjectId = null, groups = []) => ({ projectIds, defaultProjectId, groups })

test('025 仅持久化非空的联合测试命令；旧客户端漏传时保留，显式清空时移除', async () => {
  const { call, read } = fixture()
  const command = 'node integration.mjs'
  const { projects: [original, saved] } = await call({ action: 'create', name: 'A', autoFix: { repoUrl, jointTestCommand: ` ${command} ` } })
  assert.equal(original.jointTestSupported, true)
  assert.equal(saved.jointTestSupported, true)
  assert.equal(saved.autoFix.jointTestCommand, command)
  const edit = { action: 'edit', id: saved.id, name: 'B' }
  await call({ ...edit, autoFix: { repoUrl } })
  assert.equal(read().projects[1].autoFix.jointTestCommand, command)
  const before = read()
  for (const jointTestCommand of [null, {}, 'test\0', 'test\nnext', 'a'.repeat(4097)]) {
    await call({ ...edit, autoFix: { repoUrl, jointTestCommand } }, 400)
  }
  assert.deepEqual(read(), before)
  await call({ ...edit, autoFix: { repoUrl, jointTestCommand: '   ' } })
  assert.equal(Object.hasOwn(read().projects[1].autoFix, 'jointTestCommand'), false)
  assert.equal(Object.hasOwn((await call()).projects[1].autoFix, 'jointTestCommand'), false)
})

test('024 新项目由 Host 决定版本，保存不建目录，拒绝重复、包含及来源交叉', async () => {
  const checked = []
  const { call, read } = fixture([], { validateLayout: policy => checked.push(policy) })
  const codePath = resolve('isolated-output', 'app')
  const create = autoFix => ({ action: 'create', name: 'B', autoFix })
  const { projects: [inherited, project] } = await call({ ...create({ repoUrl, codePath, layoutVersion: 1 }), name: 'A' })
  assert.equal(inherited.autoFix.layoutVersion, undefined)
  assert.equal(project.layoutSupported, true)
  assert.equal(project.autoFix.layoutVersion, 2)
  assert.equal(checked[0].projectId, project.id)
  assert.equal(existsSync(codePath), false)
  const before = read()
  for (const candidate of [codePath, resolve(codePath, '..'), resolve(codePath, 'nested'), resolve(localPath, 'nested')]) {
    await call(create({ repoUrl, codePath: candidate }), 400)
  }
  await call(create({ localPath: resolve(codePath, 'src') }), 400)
  await call(create({ localPath: resolve(codePath, '..') }), 400)
  await call(create({ localPath: resolve('myroot', 'src'), codePath: resolve('myroot') }), 400)
  await call({ action: 'edit', name: 'A', id: project.id, autoFix: { repoUrl: `${repoUrl}-new`, codePath } }, 400)
  assert.deepEqual(read(), before)
})

test('024 无来源与保存路径的旧项目首次绑定采用新版，校验失败不落库', async () => {
  const projects = [{ id: 'empty', name: '空项目', archived: false, autoFix: {} }]
  const { call, read } = fixture([], { projects, validateLayout: policy => {
    if (policy.codePath) throw new RequestError('归属不匹配')
  } })
  const edit = { action: 'edit', id: 'empty', name: '空项目' }
  const before = read()
  await call({ ...edit, autoFix: { repoUrl, codePath: resolve('claimed') } }, 400)
  assert.deepEqual(read(), before)
  const saved = await call({ ...edit, autoFix: { repoUrl } })
  assert.equal(saved.projects[1].autoFix.layoutVersion, 2)
})

test('024 旧共享绑定维持原状，仅明确切换至新空目录，旧任务不改写', async t => {
  const nonempty = mkdtempSync(resolve(tmpdir(), 'layout-migration-'))
  t.after(() => rmSync(nonempty, { recursive: true, force: true }))
  writeFileSync(resolve(nonempty, '.dsh-spec-robot.json'), '{}')
  const old = resolve('old-shared')
  const source = { codePath: old, repoUrl }
  const projects = ['A', 'B'].map(name => ({ name, id: name, autoFix: source, archived: false }))
  const issues = [{ id: 1, projectId: 'A', pipeline: { worktree: resolve(old, 'old-task'), projectConfig: source } }]
  const { call, read } = fixture(issues, { projects })
  const edit = { action: 'edit', name: 'A', id: 'A', autoFix: { ...source, layoutVersion: 2 } }
  assert.equal((await call(edit)).projects[1].autoFix.layoutVersion, undefined)
  const next = resolve('new-empty')
  const change = { ...edit, autoFix: { ...source, codePath: next } }
  await call(change, 400)
  for (const codePath of ['', old, resolve(old, 'child'), nonempty]) {
    await call({ ...edit, migrateLayout: true, autoFix: { ...source, codePath } }, 400)
  }
  assert.equal(read().projects[1].autoFix.codePath, old)
  const migrated = await call({ ...change, migrateLayout: true })
  assert.equal(migrated.projects[1].autoFix.layoutVersion, 2)
  assert.equal(migrated.projects[1].autoFix.codePath, next)
  assert.equal(migrated.projects[2].autoFix.codePath, old)
  assert.deepEqual(read().issues, issues)
})

test('015 代码保存路径独立于本地来源，可回读、兼容旧客户端、省略保留、显式清空', async () => {
  const { call } = fixture()
  const codePath = resolve('output with spaces')
  const { projects: [, project] } = await call({ action: 'create', name: '路径', autoFix: { localPath, codePath } })
  assert.equal(project.autoFix.codePath, codePath)
  const edit = { action: 'edit', id: project.id, name: '路径', autoFix: { localPath } }
  await call(edit)
  assert.equal((await call()).projects[1].autoFix.codePath, codePath)
  for (const invalid of ['relative', localPath, resolve(localPath, 'nested'), resolve('package.json'), 123]) {
    await call({ ...edit, autoFix: { localPath, codePath: invalid } }, 400)
  }
  await call({ ...edit, autoFix: { localPath: resolve(codePath, 'dsh-spec-robot'), codePath } }, 400)
  assert.equal((await call()).projects[1].autoFix.codePath, codePath)
  await call({ ...edit, autoFix: { localPath, codePath: '' } })
  assert.equal((await call()).projects[1].autoFix.codePath, '')
})

test('013 单绑定和隐式默认保留；显式路由可清空，不被旧 bind 覆盖', async () => {
  const { read, call } = fixture()
  const { projects: [, { id }] } = await call({ action: 'create', name: 'A' })
  await call({ action: 'bind', botId: 'qq', projectId: id })
  const old = read()
  delete old.botRoutes
  assert.deepEqual(routing.effectiveRoute(withProjects(old), 'qq'), rule([id]))
  assert.deepEqual(routing.effectiveRoute(old, 'wx'), rule(['default']))
  await call({ action: 'route', botId: 'qq', ...rule([]) })
  assert.deepEqual((await call()).botRoutes.qq, rule([]))
  assert.deepEqual(read().botProjects, {})
  await call({ action: 'bind', botId: 'qq', projectId: 'default' }, 400)
  assert.deepEqual(routing.effectiveRoute(read(), 'qq'), rule([]))
})

test('013 双向修改只影响匹配项目，清除失效默认，防止移除群规则最后一个成员', async () => {
  const { read, call, instances } = fixture()
  const { projects: [, a], botRoutes } = await call({ action: 'create', name: 'A', botIds: ['qq', 'wx'] })
  assert.deepEqual(botRoutes, { qq: rule(['default', a.id]), wx: rule(['default', a.id]) })
  const group = { groupId: 'group-1', projectIds: [a.id] }
  const route = rule(['default', a.id], a.id, [group])
  await call({ action: 'route', botId: 'qq', ...route })
  await call({ action: 'edit', id: a.id, name: 'A2' })
  const before = read()
  const remove = { action: 'edit', id: a.id, name: 'A3', botIds: ['wx'] }
  await call(remove, 400)
  await call({ action: 'archive', id: a.id }, 400)
  assert.deepEqual(read(), before)
  await call({ action: 'route', botId: 'qq', ...rule(route.projectIds, a.id, [{ ...group, projectIds: route.projectIds }]) })
  assert.deepEqual((await call(remove)).botRoutes, {
    qq: rule(['default'], null, [{ ...group, projectIds: ['default'] }]), wx: rule(['default', a.id]),
  })
  instances.delete('wx')
  await call({ action: 'archive', id: a.id })
  assert.ok((await call()).projects[1].archived)
  await call({ action: 'route', botId: 'qq', ...route }, 400)
})

test('013 非法路由拒绝落库，已损坏路由拒绝读取而非回落默认项目', async () => {
  const { call, read } = fixture()
  const before = read()
  const group = { groupId: 'g', projectIds: ['default'] }
  for (const bad of [rule(['missing']), rule(['default', 'default']), rule([], 'default'), rule('default'),
    rule(['default'], null, [group, group]), rule(['default'], null, [{ ...group, groupId: ' ' }]),
    rule([], null, [group]), rule(['default'], null, [{ ...group, projectIds: [] }]), rule(['default'], null, [null])]) {
    await call({ action: 'route', botId: 'wx', ...bad }, 400)
    assert.throws(() => withProjects({ ...read(), botRoutes: { wx: bad } }))
  }
  await call({ action: 'route', botId: 'missing', ...rule([]) }, 400)
  for (const botIds of [['missing'], ['qq', 'qq'], null]) await call({ action: 'create', name: 'A', botIds }, 400)
  assert.deepEqual(read(), before)
})

test('013 按机器人去重已登记群，待分配只可分配一次并保留原始反馈和附件', async () => {
  const feedback = { id: 1, projectId: null, botId: 'qq', conversation: 'group:g', status: 'open', sourceText: '异常', media: [{ url: 'image' }] }
  const { call, read } = fixture([feedback, { ...feedback, id: 2, pipeline: {} }, { id: 3, botId: 'wx', conversation: 'group:g2' },
    { id: 4, botId: 'qq', conversation: 'c2c:user' }])
  const { knownGroups, projects: [, a] } = await call({ action: 'create', name: 'A' })
  assert.deepEqual(knownGroups, { qq: ['g'], wx: ['g2'] })
  const assign = { action: 'assign', id: 1, projectId: a.id }
  for (const id of [2, 3, '1', 0, 9]) await call({ ...assign, id }, 400)
  await call({ action: 'archive', id: a.id })
  await call(assign, 400)
  await call({ action: 'restore', id: a.id })
  const { issue } = await call(assign)
  assert.deepEqual(issue, { ...issue, ...feedback, projectId: a.id })
  assert.equal(issue.pipeline, undefined)
  await call({ ...assign, projectId: 'default' }, 400)
  assert.deepEqual(read().issues[0], issue)
})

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
  assert.deepEqual(project.autoFix, { ...autoFix, codePath: '', layoutVersion: 2 })
  assert.deepEqual(read().projects[1].autoFix, { ...autoFix, layoutVersion: 2 })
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
