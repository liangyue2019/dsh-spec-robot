import { randomUUID } from 'node:crypto'
import { lstatSync, readdirSync, realpathSync } from 'node:fs'
import { basename, dirname, isAbsolute, relative } from 'node:path'

const fixDir = /^fix-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function checkDirectory(root, cwd) {
  if (!isAbsolute(root) || !isAbsolute(cwd) || !fixDir.test(basename(cwd)) || relative(root, dirname(cwd))
    || !lstatSync(cwd).isDirectory() || relative(cwd, realpathSync.native(cwd)) || readdirSync(cwd).length) {
    throw new Error('修复协调目录不是本次专用空目录，停止归集。')
  }
}

function recordedEnvironment(session) {
  const events = session.snapshotEvents()
  if (events.findLast(e => e.type === 'turn/start' || e.type === 'turn/end')?.type !== 'turn/end') {
    throw new Error('未确认修复协调会话已结束，停止归集。')
  }
  const event = events.findLast(e => e.type === 'environment/change')
  if (!event) return undefined
  const id = event.data?.id
  if (typeof id !== 'string' || !id.trim()) throw new Error('修复协调会话环境记录异常。')
  return id
}

// 宿主只对尚无环境记录的会话补记当前工作区的多根环境。使用真实单根环境并在
// 落盘后移除它的空登记，历史会话此后仍保留原 cwd，不会因侧栏归集增加写根。
export async function sealFixSession(ctx, session, expectedRoot) {
  const registry = ctx.get('workspaceRegistry')
  const sessions = ctx.get('sessions')
  const cwd = session?.header?.cwd
  if (!sessions?.flush || !registry?.environments?.get || !session?.id || !cwd || session.header.origin === 'subagent') {
    throw new Error('无法核验修复主会话或持久化环境，停止归集。')
  }
  function check(expectedId) {
    checkDirectory(expectedRoot, cwd)
    if (registry.resolveBySession(session.id) || recordedEnvironment(session) !== expectedId) {
      throw new Error('修复会话归属或环境已变更，停止归集。')
    }
  }
  let id = recordedEnvironment(session)
  check(id)
  if (id) {
    if (registry.environments.get(id)) throw new Error('修复会话已绑定有效环境，不能自动更换。')
    // 上一次 flush 可能失败，内存里已有事件不代表已落盘。
    await sessions.flush(session)
  } else {
    if ((await registry.findByMainDirectory(cwd)).length) throw new Error('修复目录已有登记，拒绝接管。')
    const title = `修复会话隔离 · ${randomUUID()}`
    const workspace = await registry.create(cwd, title)
    id = workspace.defaultEnvironmentId
    function ownedAndEmpty() {
      const current = registry.get(workspace.id)
      const resources = id && registry.environments.get(id)?.resources
      return current?.title === title && current.defaultEnvironmentId === id && current.sessionIds.length === 0
        && resources?.length === 1 && resources[0].kind === 'dir' && !relative(cwd, resources[0].path)
    }
    if (!ownedAndEmpty()) throw new Error('修复目录已被其他工作区使用，保留登记。')
    try {
      check(undefined)
      session.append('environment/change', { id })
      await sessions.flush(session)
    } finally {
      if (!ownedAndEmpty() || !await registry.delete(workspace.id)) throw new Error('隔离登记已变化或无法移除，停止归集。')
    }
  }
  check(id)
  if (registry.environments.get(id)) throw new Error('无法确认修复会话的单目录隔离。')
}
