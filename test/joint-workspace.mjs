import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, mkdirSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sealFixSession } from '../issueWorkspace.js'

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
