import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createJointRuntime } from '../jointRuntime.js'

function fixture(t) {
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'joint-runtime-')))
  const root = join(base, 'joint'), paths = ['api', 'web'].map(name => join(base, name))
  for (const path of paths) mkdirSync(path)
  const sessions = new Map(), attached = new Set(), calls = []
  let listener
  function newAgent(cwd, id = randomUUID()) {
    const session = { id, cwd, mode: 'danger-full-access', sandboxRoot: cwd }
    session.setSandboxMode = name => { session.mode = name; session.sandboxRoot = session.cwd }
    const a = { id, session, ctx: { tools: {
      restrict({ allow }) { a.allow = allow }, guard(fn) { a.check = (name, args = {}) => fn({ name, arguments: args, agent: a }) },
    } } }
    sessions.set(id, a)
    return a
  }
  const workspace = { id: 'workspace', defaultEnvironmentId: 'env', sessionIds: [], attachSession(id){if(!this.sessionIds.includes(id))this.sessionIds.unshift(id);attached.add(id)},
    getSessionHeaders(){return this.sessionIds.map(id=>({id,cwd:sessions.get(id).session.cwd}))},
    setTitle(title) { this.title = title } }
  const grantCalls=[]
  const services = {
    workspaceRegistry: { create: (cwd, title) => { workspace.title = title; workspace.root = cwd; return workspace }, get: id => id === workspace.id ? workspace : undefined,
      findByMainDirectory: async path => path === workspace.root ? [workspace] : [],
      environments: { mainDirectory: () => workspace.root, get: () => workspace.resources && ({ resources: workspace.resources }),
        setResources: (id, resources) => { assert.equal(id, 'env'); workspace.resources = resources } },
      resolveBySession: id => attached.has(id) ? workspace : undefined },
    sessionTitle: { rename(session, title) { session.title = title } },
    sessionController: { create: ({ cwd }) => ({ sessionId: newAgent(cwd).id }), resolveAgent: id => ({ agent: sessions.get(id) }) },
    workingDirectory: { get: session => session.cwd },
    sandboxPolicy: { resolve: ({ session }) => ({ mode: session.mode, workspaceRoot: session.sandboxRoot }),
      registerWritableRoot(session, dir) { assert.ok(attached.has(session.id), 'grant occurs after the session appears in its Workspace');session.extraWritableRoots ??= new Set();session.extraWritableRoots.add(dir);grantCalls.push(dir);return () => session.extraWritableRoots.delete(dir) } },
    permissionPresets: { set: (session, name) => session.setSandboxMode(name) },
    subagents: { async startActivation(spec) {
      assert.equal(spec.provider, 'spawn'); assert.equal(spec.delivery, 'caller')
      const child = newAgent(spec.cwd, spec.childId)
      child.session.mode = spec.parent.session.mode
      await listener({ agent: child })
      calls.push(spec)
      const result = Promise.resolve({ stopReason: spec.label, output: [{ type: 'text', text: '执行完成' }] })
      return { childId: child.id, result, async dispose() {} }
    } },
  }
  const effects = []
  const runtime = createJointRuntime({ get: name => services[name], effect(fn) { effects.push(fn) }, on(name, fn) {
    assert.equal(name, 'agent/created'); listener = fn; return () => { listener = undefined }
  } })
  const lead = (phase, workspaceId) => runtime.createLead({ id: 12, title: '登录', root, paths, phase, workspaceId })
  const start = (parent, phase, label = 'completed', worktree = paths[0]) => runtime.spawnChild({
    parent, phase, worktree, label, text: '项目工作', onReady({ agentId, sessionId }) {
      assert.equal(agentId, sessionId); assert.ok(!sessions.has(sessionId))
    },
  })
  t.after(async () => { await runtime.dispose(); rmSync(base, { recursive: true, force: true }) })
  const compact = agent => {
    const next = newAgent(agent.session.cwd, agent.id)
    listener({ agent: next, source: 'compact' })
    return next
  }
  return { services, runtime, lead, start, root, paths, workspace, attached, sessions, calls, compact, grantCalls }
}

test('020 工作区只用问题标题，历史会话保留且不同轮次可辨认', async t => {
  const f = fixture(t)
  const first = await f.lead('analysis')
  assert.equal(f.workspace.title, '[#12] 登录')
  f.services.workspaceRegistry.create = () => assert.fail('已有工作区不应新建')
  const second = await f.runtime.createLead({ id: 12, title: '登录', root: f.root, paths: f.paths,
    phase: 'analysis', round: 2, workspaceId: first.workspaceId })
  assert.equal(first.workspaceId, second.workspaceId)
  assert.notEqual(first.agent.session.title, second.agent.session.title)
  assert.match(second.agent.session.title, /第2轮/)
  assert.deepEqual([...f.attached], [first.sessionId, second.sessionId])
  const other = join(f.root, 'other')
  await assert.rejects(f.runtime.createLead({ id: 13, title: '其他', root: other, paths: f.paths,
    phase: 'analysis', workspaceId: first.workspaceId }), /工作区/)
  assert.equal(f.workspace.title, '[#12] 登录')
})

test('020 仅刷新插件已知目录，不接管用户新增目录或陌生会话', async t => {
  const f = fixture(t)
  const first = await f.lead('analysis')
  const options = { id: 12, title: '登录', root: f.root, paths: [f.paths[0]], previousPaths: f.paths,
    knownSessions: [first.sessionId], phase: 'analysis', round: 2, workspaceId: first.workspaceId }
  f.workspace.sessionIds = [first.sessionId, 'other']
  await assert.rejects(f.runtime.createLead(options), /其他目录或会话/)
  f.workspace.sessionIds.pop()
  f.workspace.resources.push({ kind: 'dir', path: join(f.root, 'custom') })
  await assert.rejects(f.runtime.createLead(options), /其他目录或会话/)
  assert.equal(f.workspace.resources.length, 4)
  f.workspace.resources.pop()
  await f.runtime.createLead(options)
  assert.deepEqual(f.workspace.resources.map(r => r.path), [f.root, f.paths[0]])
})

test('019 分析及验证共享多根环境，子会话绑定先于投递，主从均只读', async t => {
  const f = fixture(t)
  const analysis = await f.lead('analysis')
  assert.deepEqual(f.workspace.resources.map(r => r.path), [f.root, ...f.paths])
  for (const phase of ['analysis', 'verify']) {
    const parent = phase === 'analysis' ? analysis : await f.lead(phase, analysis.workspaceId)
    assert.ok(f.attached.has(parent.sessionId))
    assert.equal(parent.agent.check('spec_robot_joint'), undefined)
    assert.ok(parent.agent.check('spec_robot_issue_pipeline'))
    assert.ok(parent.agent.check('write', { file_path: 'x' }))
    assert.equal(parent.agent.check('read', { file_path: join(f.paths[1], 'x') }), undefined)
    const child = await f.start(parent.agent, phase)
    const scoped = f.sessions.get(child.agentId)
    assert.ok(scoped.check('write', { file_path: 'x' }))
    assert.ok(scoped.check('read', { file_path: join(f.paths[1], 'x') }))
    assert.equal(scoped.check('grep', { pattern: 'hello' }), undefined)
    assert.equal(scoped.check('spec_robot_issue_pipeline'), undefined)
    await child.agent.whenIdle()
    assert.equal(child.agent.jointOutput, '执行完成')
    assert.ok(f.compact(scoped).check('write', { file_path: 'x' }))
    assert.ok(f.compact(parent.agent).check('pwsh'))
  }
})

test('025 修复协调会话创建时归组并获全部项目写根；项目外拒绝且子 Agent 仍按项目隔离', async t => {
  const f = fixture(t)
  const analysis = await f.lead('analysis')
  const parent = await f.lead('fix', analysis.workspaceId)
  assert.ok(f.attached.has(parent.sessionId))
  assert.deepEqual(f.grantCalls, f.paths)
  assert.equal(parent.agent.session.mode, 'workspace-write')
  assert.equal(f.workspace.sessionIds.includes(parent.sessionId), true)
  assert.equal(parent.agent.check('write', { file_path: 'x' }), undefined)
  assert.equal(parent.agent.check('write', { file_path: join(f.paths[0], 'src', 'x') }), undefined)
  assert.equal(parent.agent.check('write', { file_path: join(f.paths[1], 'api', 'x') }), undefined)
  assert.ok(parent.agent.check('write', { file_path: join(f.root, 'outside.txt') }))
  assert.equal(parent.agent.check('read', { file_path: join(f.paths[1], 'src', 'x') }), undefined)
  const { agent, sessionId } = await f.start(parent, 'fix')
  const child = f.sessions.get(sessionId)
  assert.equal(child.check('write', { file_path: 'src/new/a' }), undefined)
  assert.equal(child.check('edit', { file_path: join(f.paths[0], 'test.js') }), undefined)
  assert.ok(child.check('pwsh'))
  assert.ok(child.check('write', { file_path: 'x', sandbox_permissions: 'danger-full-access' }))
  symlinkSync(f.paths[1], join(f.paths[0], 'link'), 'junction')
  for (const path of ['../web/x', '.git/config', '.env', join(f.paths[1], 'x'), 'link/x']) {
    assert.ok(child.check('edit', { file_path: path }))
    assert.ok(child.check('apply_patch', { input: `*** Begin Patch\n*** Update File: a\n*** Move to: ${path}\n+x\n*** End Patch` }))
  }
  assert.equal(child.check('apply_patch', { input: '*** Begin Patch\n*** Add File: src/x\n+body\n*** End Patch' }), undefined)
  await agent.whenIdle()
  await assert.rejects(f.start(parent, 'verify'), /阶段/)
  await assert.rejects(f.start(parent, 'fix', 'completed', f.root), /项目/)
  assert.deepEqual([...parent.agent.session.extraWritableRoots], f.paths)
  await f.runtime.dispose()
  assert.equal(parent.agent.session.extraWritableRoots.size, 0)
})

test('019 子会话异常停止一律拒绝、宿主禁用委派或权限不足不启动', async t => {
  const f = fixture(t)
  const parent = await f.lead('analysis')
  for (const reason of ['aborted', 'error', 'refusal', 'max-tokens']) {
    const { agent } = await f.start(parent.agent, 'analysis', reason)
    await assert.rejects(agent.whenIdle(), /未正常完成/)
  }
  f.services.subagents.resolveMaxDepth = () => 0
  await assert.rejects(f.start(parent.agent, 'analysis'), /禁用/)
  delete f.services.permissionPresets
  const root=join(f.root,'fix-abcdef12-1234-4234-9234-1234567890ab')
  mkdirSync(root)
  f.workspace.root=f.root
  f.workspace.resources=[{kind:'dir',path:f.root},...f.paths.map(path=>({kind:'dir',path}))]
  await assert.rejects(f.runtime.createLead({id:12,title:'登录',root:f.root,paths:f.paths,phase:'fix',workspaceId:parent.workspaceId}), /受限写入权限服务/)
  assert.equal(f.calls.length, 4)
})
