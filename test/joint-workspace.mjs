import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, mkdirSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { attachJointCoordinator, attachSingleSession, sealFixSession } from '../issueWorkspace.js'

function fixture(t) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'joint-seal-')))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const cwd = join(root, `fix-${randomUUID()}`)
  mkdirSync(cwd)
  const events = [{ type: 'turn/start' }, { type: 'turn/end' }], calls = []
  const session = {
    id: randomUUID(), header: { cwd }, snapshotEvents: () => events.slice(),
    append(type, data) { calls.push('append'); events.push({ type, data }) },
  }
  let workspace
  const registry = {
    get: id => workspace?.id === id ? workspace : undefined,
    resolveBySession: id => workspace?.sessionIds.includes(id) ? workspace : undefined,
    async findByMainDirectory() { return workspace ? [workspace] : [] },
    environments: { get: id => workspace?.defaultEnvironmentId === id
      ? { id, resources: [{ kind: 'dir', path: cwd }] } : undefined },
    async create(path, title) {
      assert.equal(path, cwd)
      calls.push('create')
      return workspace ??= { id: randomUUID(), title, defaultEnvironmentId: randomUUID(), sessionIds: [] }
    },
    async delete(id) {
      assert.equal(id, workspace.id)
      calls.push('delete'); workspace = undefined; return true
    },
  }
  const services = { workspaceRegistry: registry, sessions: {
    async flush(target) { assert.equal(target, session); calls.push('flush') },
  } }
  const seal = () => sealFixSession({ get: key => services[key] }, session, root)
  return { root, cwd, registry, events, services, calls, session, seal }
}

test('020 将修复会话固定在原目录，先持久化再移除空登记，重试不改写环境', async t => {
  const f = fixture(t)
  await f.seal()
  assert.deepEqual(f.calls, ['create', 'append', 'flush', 'delete'])
  const record = f.events.at(-1)
  assert.equal(record.type, 'environment/change')
  assert.ok(record.data.id)
  assert.equal(f.registry.environments.get(record.data.id), undefined)
  await f.seal()
  assert.equal(f.events.filter(e => e.type === 'environment/change').length, 1)
  assert.equal(f.calls.filter(c => c === 'create').length, 1)
  assert.equal(realpathSync.native(f.cwd), f.cwd)
})

test('020 已有工作区、并发抢占和已有有效环境均保留，不覆盖或删除', async t => {
  const f = fixture(t)
  const existing = await f.registry.create(f.cwd, '用户目录')
  await assert.rejects(f.seal())
  f.registry.findByMainDirectory = async () => []
  await assert.rejects(f.seal())
  f.events.push({ type: 'environment/change', data: { id: existing.defaultEnvironmentId } })
  await assert.rejects(f.seal())
  assert.equal(f.registry.get(existing.id), existing)
  assert.ok(!f.calls.includes('delete') && !f.calls.includes('append'))
})

test('020 归集前拒绝未结束的会话、越界目录和链接', async t => {
  const f = fixture(t)
  f.events.push({ type: 'turn/start' })
  await assert.rejects(f.seal())
  f.events.pop()
  f.session.header.cwd = f.root
  await assert.rejects(f.seal())
  f.session.header.cwd = join(f.root, `fix-${randomUUID()}`)
  symlinkSync(f.cwd, f.session.header.cwd, 'junction')
  await assert.rejects(f.seal())
  assert.deepEqual(f.calls, [])
})

test('020 持久化失败拒绝归集，重试必须重新 flush；并发加入其他会话时保留登记', async t => {
  const f = fixture(t)
  const flush = f.services.sessions.flush
  f.services.sessions.flush = async () => { throw new Error('flush failed') }
  await assert.rejects(f.seal())
  f.services.sessions.flush = flush
  await f.seal()
  assert.equal(f.calls.filter(c => c === 'flush').length, 1)
  const other = fixture(t)
  other.services.sessions.flush = async () => {
    const [workspace] = await other.registry.findByMainDirectory()
    workspace.sessionIds.push('other')
  }
  await assert.rejects(other.seal())
  assert.ok(!other.calls.includes('delete'))
})

function singleFixture(t) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'single-issue-')))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const path = join(root, 'issue-13')
  mkdirSync(path)
  const issue = { id: 13, title: '表格列设置', pipeline: { worktree: path } }
  const rows = [], resources = [{ kind: 'dir', path }]
  const registry = {
    async findByMainDirectory(dir) { assert.equal(dir, path); return rows.slice() },
    resolveBySession(id) { return rows.find(row => row.sessionIds.includes(id)) },
    get(id) { return rows.find(row => row.id === id) },
    environments: { get: () => ({ resources }) },
    async create(dir, title) {
      assert.equal(dir, path)
      const row = { id: randomUUID(), defaultEnvironmentId: randomUUID(), title, sessionIds: [],
        async setTitle(value) { this.title = value },
        async attachSession(id) { this.sessionIds.unshift(id) },
        getSessionHeaders() { return this.sessionIds.map(id => ({ id, cwd: path })) },
      }
      rows.push(row)
      return row
    },
  }
  const ctx = { get: key => key === 'workspaceRegistry' ? registry : undefined }
  const attach = sid => attachSingleSession(ctx, issue, path, sid)
  return { registry, root, path, resources, rows, attach }
}

test('025 联合修复立即归组，允许同根历史私有目录并拒绝其他会话和越界目录', async t => {
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'joint-visible-fix-')))
  t.after(() => rmSync(base, {recursive:true,force:true}))
  const root=join(base,'issue-14'), privateRoot=join(root,'fix-private'), oldPrivate=join(root,'fix-155f07a0-3cbd-4139-95fa-7e1d52bcc7a9'), api=join(base,'api'), ui=join(base,'ui')
  for(const dir of [root,privateRoot,oldPrivate,api,ui]) mkdirSync(dir,{recursive:true})
  let sessionIds=[]
  const workspace={id:'joint',title:'[#14] 标题',defaultEnvironmentId:'env',sessionIds:[],async attachSession(id){this.sessionIds.push(id)},
     getSessionHeaders(){return this.sessionIds.map(id=>({id,cwd:id==='fix'?privateRoot:id==='root'?root:id==='old'?oldPrivate:join(base,'outside')}))},async setTitle(v){this.title=v}}
  const resources=[root,ui,api].map(path=>({kind:'dir',path}))
  const registry={async findByMainDirectory(path){return path===root?[workspace]:[]},get(id){return id==='joint'?workspace:undefined},
    resolveBySession(id){return workspace.sessionIds.includes(id)?workspace:undefined},environments:{get(){return {resources}},mainDirectory(){return root}}}
  const ctx={get(name){return name==='workspaceRegistry'?registry:undefined}}
  const workspaceId=await attachJointCoordinator(ctx,{id:14,title:'标题'},root,'fix',[ui,api],privateRoot)
  assert.equal(workspaceId,'joint')
  assert.deepEqual(workspace.sessionIds,['fix'])
  assert.equal(registry.resolveBySession('fix'),workspace)
  assert.equal(realpathSync.native(privateRoot),privateRoot)
  assert.equal(resources.length,3)
  workspace.sessionIds.push('old')
  assert.equal(await attachJointCoordinator(ctx,{id:14,title:'标题'},root,'fix',[ui,api],privateRoot),'joint')
  workspace.getSessionHeaders=()=>[{id:'fix',cwd:root}]
  await assert.rejects(attachJointCoordinator(ctx,{id:14,title:'标题'},root,'fix',[ui,api],privateRoot))
})

test('021 单项目分析、修复、验证归于同一工作区，重复挂接不改变顺序', async t => {
  const f = singleFixture(t)
  const id = await f.attach('analysis')
  for (const sid of ['fix', 'verify', 'fix']) assert.equal(await f.attach(sid), id)
  assert.equal(f.rows.length, 1)
  assert.equal(f.rows[0].title, '[#13] 表格列设置')
  assert.deepEqual(f.rows[0].sessionIds, ['verify', 'fix', 'analysis'])
  assert.deepEqual(f.resources, [{ kind: 'dir', path: f.path }])
})

test('021 旧分析登记可升级，拒绝其他工作区、多个根目录及重复登记', async t => {
  const f = singleFixture(t)
  const row = await f.registry.create(f.path, '问题 #13 分析')
  await row.attachSession('analysis')
  await f.attach('fix')
  assert.equal(row.title, '[#13] 表格列设置')
  f.resources.push({ kind: 'dir', path: f.root })
  await assert.rejects(f.attach('verify'))
  f.resources.pop()
  row.title = '用户工作区'
  await assert.rejects(f.attach('verify'))
  assert.equal(row.title, '用户工作区')
  row.title = '[#13] 表格列设置'
  await f.registry.create(f.path, row.title)
  await assert.rejects(f.attach('verify'))
  assert.deepEqual(row.sessionIds, ['fix', 'analysis'])
})

test('021 不迁移已属其他工作区的会话，不给来源不明的会话增添写根', async t => {
  const f = singleFixture(t)
  const row = await f.registry.create(f.path, '问题 #13 分析')
  await row.attachSession('analysis')
  row.getSessionHeaders = () => [{ id: 'analysis', cwd: f.root }]
  await assert.rejects(f.attach('fix'))
  assert.equal(row.title, '问题 #13 分析')
  f.registry.resolveBySession = () => ({ id: 'other' })
  await assert.rejects(f.attach('verify'))
  assert.deepEqual(row.sessionIds, ['analysis'])
})
