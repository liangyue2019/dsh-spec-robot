import { randomUUID } from 'node:crypto'
import { lstatSync, readdirSync, realpathSync } from 'node:fs'
import { basename, dirname, isAbsolute, relative } from 'node:path'

const fixDir = /^fix-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

// 会话跟随所属工作区的环境，故不能把单仓执行者挂到带额外目录的用户工作区。
export async function attachSingleSession(ctx, issue, worktree, sessionId) {
  const registry = ctx.get?.('workspaceRegistry')
  if (!registry?.findByMainDirectory || !registry.environments?.get || !registry.resolveBySession || !sessionId) {
    throw new Error('缺少工作区归属核验能力。')
  }
  const same = path => typeof path === 'string' && isAbsolute(path) && !relative(worktree, path)
  if (!Number.isSafeInteger(issue.id) || issue.id <= 0 || !isAbsolute(worktree) || basename(worktree) !== `issue-${issue.id}`
    || !lstatSync(worktree).isDirectory() || !same(realpathSync.native(worktree))
    || (issue.pipeline?.worktree && !same(issue.pipeline.worktree))) throw new Error('并非该问题的专用工作目录。')

  const label = `[#${issue.id}] ${issue.title}`.slice(0, 80)
  const oldLabel = `问题 #${issue.id} 分析`
  const existing = await registry.findByMainDirectory(worktree)
  if (existing.length > 1) throw new Error('专用目录有多个工作区登记，无法判断归属。')
  const owner = registry.resolveBySession(sessionId)
  if (owner && owner.id !== existing[0]?.id) throw new Error('会话已属于其他工作区。')
  const workspace = existing[0] ?? await registry.create(worktree, label)
  function checked() {
    const current = registry.get(workspace.id)
    const resources = current && registry.environments.get(current.defaultEnvironmentId)?.resources
    const headers = current?.getSessionHeaders()
    if (!current || ![oldLabel, label].includes(current.title) || resources?.length !== 1
      || resources[0].kind !== 'dir' || !same(resources[0].path) || headers?.length !== current.sessionIds.length
      || headers.some(h => h.origin || !same(h.cwd))) throw new Error('工作区名称、会话或目录范围不匹配，未接管现有登记。')
    return current
  }
  if (checked().title === oldLabel) await workspace.setTitle(label)
  const current = checked()
  if (!current.sessionIds.includes(sessionId)) await current.attachSession(sessionId)
  if (registry.resolveBySession(sessionId)?.id !== workspace.id) throw new Error('会话未能归入问题工作区。')
  return workspace.id
}

/** Attach a joint coordinator without widening its OS or tool write boundary. */
export async function attachJointCoordinator(ctx, issue, root, sessionId, expectedPaths, privateRoot, attach = true) {
  const registry = ctx.get?.('workspaceRegistry')
  if (!registry?.findByMainDirectory || !registry.environments?.get || !registry.resolveBySession || !sessionId ||
      !Number.isSafeInteger(issue.id) || issue.id <= 0 || !isAbsolute(root) || !lstatSync(root).isDirectory() ||
      !samePath(root, realpathSync.native(root))) throw new Error('无法核验联合工作区归属。')
  const paths = [...new Set(expectedPaths)]
  if (paths.length < 2 || paths.some(path => !isAbsolute(path) || !lstatSync(path).isDirectory() || !samePath(path, realpathSync.native(path)))) {
    throw new Error('联合项目目录无效或经过链接。')
  }
  const existing = await registry.findByMainDirectory(root)
  const owner = registry.resolveBySession(sessionId)
  if (existing.length > 1 || owner && owner.id !== existing[0]?.id) throw new Error('联合会话已有其他工作区归属。')
  const label = `[#${issue.id}] ${issue.title}`.slice(0, 80)
  const oldLabel = `[#${issue.id}] 联合分析 · ${issue.title}`.slice(0, 80)
  const workspace = existing[0] ?? await registry.create(root, label)
  function checked() {
    const current = registry.get(workspace.id)
    const resources = current && registry.environments.get(current.defaultEnvironmentId)?.resources
    const headers = current?.getSessionHeaders()
    const allowed = [root, ...paths]
    if (!current || ![label, oldLabel].includes(current.title) || !resources ||
        resources.length !== allowed.length || resources.some((resource, index) => resource.kind !== 'dir' || !samePath(resource.path, allowed[index])) ||
        headers?.length !== current.sessionIds.length || headers.some(header => header.origin ||
          !(allowed.some(path => samePath(header.cwd, path)) ||
            (header.id === sessionId && samePath(privateRoot, header.cwd)) || isPrivateFixDirectory(root, header.cwd)))) {
      throw new Error('联合工作区名称、会话或目录范围不匹配，未归集。')
    }
    return current
  }
  checked()
  if (workspace.title !== label) await workspace.setTitle(label)
  const current = checked()
  if (attach) {
    if (!current.sessionIds.includes(sessionId)) await current.attachSession(sessionId)
    if (privateRoot && !samePath(privateRoot, registry.get(workspace.id)?.getSessionHeaders().find(header => header.id === sessionId)?.cwd)) {
      throw new Error('联合修复会话的独立写入目录不匹配。')
    }
    if (registry.resolveBySession(sessionId)?.id !== workspace.id) throw new Error('联合会话未能归入问题工作区。')
  }
  return workspace.id
}

function samePath(expected, value) {
  return typeof expected === 'string' && typeof value === 'string' && isAbsolute(value) && !relative(expected, value)
}

function isPrivateFixDirectory(root, value) {
  try {
    return typeof value === 'string' && isAbsolute(value) && fixDir.test(basename(value)) &&
      samePath(root, dirname(value)) && lstatSync(value).isDirectory() && samePath(value, realpathSync.native(value))
  } catch {
    return false
  }
}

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
