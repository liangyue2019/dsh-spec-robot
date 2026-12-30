import { randomUUID } from 'node:crypto'
import { lstatSync, mkdirSync, realpathSync } from 'node:fs'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { attachJointCoordinator } from './issueWorkspace.js'

const stages = { analysis: '联合分析', fix: '协同修复', verify: '联合验证' }
const reads = ['read', 'grep', 'glob']
const edits = ['write', 'edit', 'apply_patch']

function physicalDir(path) {
  if (!isAbsolute(path) || !lstatSync(path).isDirectory()) throw new Error('联合工作区要求实际存在的绝对目录')
  const physical = realpathSync.native(path)
  if (relative(physical, path)) throw new Error('联合工作目录不能经过链接')
  return physical
}

// 既检查词法边界，也检查每个现存分量。新文件的父目录可能尚不存在。
function inRoot(root, path, writing) {
  const rel = relative(root, path)
  if (rel === '') return !writing
  if (isAbsolute(rel) || rel === '..' || rel.startsWith(`..${sep}`)) return false
  let current = root
  for (const part of rel.split(sep)) {
    if (/^(?:\.git|git~1|\.env(?:\..*)?)[ .]*$/i.test(part) || /[:\0]|[. ]$/.test(part)) return false
    current = join(current, part)
    const stat = lstatSync(current, { throwIfNoEntry: false })
    if (stat?.isSymbolicLink() || (writing && stat?.isFile() && stat.nlink > 1)) return false
  }
  return true
}

function targets(name, args) {
  if (name === 'glob' || name === 'grep') return [args.path ?? '.']
  if (name !== 'apply_patch') return [args.file_path]
  // 与宿主补丁标记对齐，预检全部目标（含移动目的地），不可只检查第一个文件。
  const paths = []
  for (const line of args.input.split('\n')) {
    const header = line.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '')
    const match = /^\*\*\* (?:Add File|Delete File|Update File|Move to): (.+)$/su.exec(header)
    if (match) paths.push(match[1])
    else if (header.startsWith('*** ') && !['*** Begin Patch', '*** End Patch', '*** End of File'].includes(header)) return []
  }
  return paths
}

function restrict(ctx, agent, stage, cwd, roots, child) {
  const writing = stage === 'fix'
  const report = child ? 'spec_robot_issue_pipeline' : 'spec_robot_joint'
  const allow = [...reads, report, ...(writing ? edits : [])]
  const tools = agent.ctx?.tools
  if (!tools?.restrict || !tools.guard) throw new Error('缺少受限工具作用域，不能启动联合会话')
  tools.restrict({ allow })
  tools.guard(exec => {
    if (!allow.includes(exec.name) || exec.host || exec.arguments?.sandbox_permissions) return '联合会话不允许此工具或权限提升。'
    if (exec.name === report) return
    try {
      const args = exec.arguments
      const write = edits.includes(exec.name)
      const work = ctx.get('workingDirectory')?.get(agent.session) ?? cwd
      if (relative(work, cwd) || physicalDir(work) !== cwd) return '联合会话工作目录已变化。'
      if (write && stage === 'fix') {
        const policy = ctx.get('sandboxPolicy')?.resolve({ session: agent.session })
        if (policy?.mode !== 'workspace-write' || physicalDir(policy.workspaceRoot) !== cwd) return '项目写入权限或工作区边界已变化。'
      }
      if (write && stage !== 'fix') return '联合分析与验收协调者只读；项目改动必须由受限子会话完成。'
      if (args.pattern && exec.name === 'glob' && (isAbsolute(args.pattern) || args.pattern.includes('..'))) return '请使用目录内相对匹配模式。'
      const paths = targets(exec.name, args)
      if (paths.length && paths.every(path => typeof path === 'string' && path && !/[\0\r\n]/.test(path)
        && !/^(?:~|[a-z]:(?![\\/])|[\\/]{2})/i.test(path)
        && !path.split(/[\\/]/).includes('..') && roots.some(root => inRoot(root, resolve(cwd, path), write)))) return
    } catch { /* 无法核实路径时拒绝，不将系统异常暴露给模型。 */ }
    return '仅允许访问本次授权的工作目录；不得操作链接、Git 元数据或环境凭据。'
  })
}

export function createJointRuntime(ctx) {
  const scopes = new Map()
  const running = new Set()
  const leads = new WeakMap()
  const lifetime = new AbortController()
  // 该事件在接收首条 prompt 前串行等待。相同会话压缩、重建 Agent 后也需重新挂载。
  const unlisten = ctx.on?.('agent/created', ({ agent }) => {
    const request = scopes.get(agent.id)
    if (!request) return
    lifetime.signal.throwIfAborted()
    restrict(ctx, agent, request.phase, request.cwd, request.roots, request.child)
    request.protected = true
  })
  const disposers = []

  async function createLead({ id, phase, paths, title, root, workspaceId, round = 1, previousPaths, knownSessions = [] }) {
    lifetime.signal.throwIfAborted()
    const controller = ctx.get('sessionController')
    const registry = ctx.get('workspaceRegistry')
    if (!controller || !registry || !ctx.on || !ctx.get('subagents')?.startActivation) throw new Error('宿主缺少联合工作区或原生子 Agent 能力')
    if (!Object.hasOwn(stages, phase) || !isAbsolute(root)) throw new Error('联合阶段或目录无效')
    const dirs = paths.map(physicalDir)
    if (!dirs.length || new Set(dirs).size !== dirs.length) throw new Error('项目目录为空或重复')
    mkdirSync(root, { recursive: true })
    let cwd = physicalDir(root)
    let workspace
    const heading = `[#${id}] 第${round}轮 · ${stages[phase]} · ${title}`.slice(0, 80)
    const label = `[#${id}] ${title}`.slice(0, 80)
    if (phase === 'fix') {
      workspace = workspaceId && registry.get(workspaceId)
      if (!workspace) throw new Error('联合修复工作区已不存在')
      if (relative(registry.environments.mainDirectory(workspace.defaultEnvironmentId), cwd)) throw new Error('联合修复工作区与问题目录不一致')
      if (workspace.title !== label && workspace.title !== `[#${id}] 联合分析 · ${title}`.slice(0, 80)) throw new Error('工作区名称已变更，请核对归属')
      const resources = registry.environments.get(workspace.defaultEnvironmentId)?.resources
      if (!resources || resources.length !== dirs.length + 1 || [cwd, ...dirs].some((path, index) =>
        resources[index]?.kind !== 'dir' || relative(path, resources[index].path))) throw new Error('联合修复工作区目录与项目不一致，拒绝授权')
      // Dedicated cwd roots the shell and agent tools. Extra Host grants are
      // limited to this round's participating project worktrees.
      cwd = join(cwd, `fix-${randomUUID()}`)
      mkdirSync(cwd)
    } else {
      workspace = workspaceId && registry.get(workspaceId)
      let created = false
      if (!workspace) {
        if (phase !== 'analysis') throw new Error('联合工作区已不存在')
        const found = await registry.findByMainDirectory?.(cwd) ?? []
        if (found.length > 1 || (found.length && found[0].title !== label)) throw new Error('联合工作区目录存在其他登记')
        if (found.length && (workspaceId || found[0].sessionIds?.length)) throw new Error('工作区身份无法确认，请核对登记')
        workspace = found[0] ?? await registry.create(cwd, label)
        created = !found.length
      }
      if (relative(registry.environments.mainDirectory(workspace.defaultEnvironmentId), cwd)) throw new Error('工作区与本问题目录不一致')
      if (phase === 'analysis') {
        if (workspace.title !== label && workspace.title !== `[#${id}] 联合分析 · ${title}`.slice(0, 80)) throw new Error('工作区名称已变更，请先核对归属')
        const resources = [cwd, ...dirs].map(path => ({ kind: 'dir', path }))
        const previous = registry.environments.get(workspace.defaultEnvironmentId)?.resources
        const samePaths = list => previous?.length === list.length && previous.every((r, i) =>
          r.kind === 'dir' && typeof list[i] === 'string' && !relative(r.path, list[i]))
        if (!samePaths([cwd, ...dirs])) {
          if ((!created && !samePaths([cwd, ...(previousPaths ?? [])])) || (created && previous && !samePaths([cwd]))
            || workspace.sessionIds?.some(sid => !knownSessions.includes(sid))) {
            throw new Error('工作区含其他目录或会话，未覆盖原有设置，请先核对。')
          }
          await registry.environments.setResources(workspace.defaultEnvironmentId, resources)
        }
        if (workspace.title !== label) await workspace.setTitle(label)
      } else if (phase === 'fix') {
        if (workspace.title !== label && workspace.title !== `[#${id}] 联合分析 · ${title}`.slice(0, 80)) {
          throw new Error('工作区名称已变更，请先核对归属')
        }
        const resources = registry.environments.get(workspace.defaultEnvironmentId)?.resources
        if (!resources || resources.length !== dirs.length + 1 ||
          ![cwd, ...dirs].every((path, index) => resources[index]?.kind === 'dir' && !relative(path, resources[index].path))) {
          throw new Error('联合修复工作区资源与本轮项目不一致，保留原登记。')
        }
      }
    }
    const { sessionId } = await controller.create({ cwd })
    const { agent } = await controller.resolveAgent(sessionId)
    if (!agent?.id || !sessionId) throw new Error('未获得联合协调会话身份')
    if (phase === 'fix') {
      const sandbox = ctx.get('sandboxPolicy')
      const resolvePolicy = () => sandbox?.resolve({ session: agent.session })
      if (resolvePolicy()?.mode === 'danger-full-access') {
        const presets = ctx.get('permissionPresets')
        if (!presets?.set) throw new Error('缺少受限写入权限服务')
        presets.set(agent.session, 'workspace-write')
      }
      const policy = resolvePolicy()
      if (policy?.mode !== 'workspace-write' || physicalDir(policy.workspaceRoot) !== cwd) {
        throw new Error('无法保证修复会话的受限写入边界')
      }
      if (!sandbox?.registerWritableRoot) throw new Error('宿主不支持项目专属写入目录')
    }
    restrict(ctx, agent, phase, cwd, [cwd, ...dirs], false)
    scopes.set(agent.id, { phase, cwd, roots: [cwd, ...dirs], child: false })
    if (phase === 'fix') {
      const grants = []
      try {
        const attachedId = await attachJointCoordinator(ctx, { id, title }, root, sessionId, dirs, cwd, false)
        if (attachedId !== workspaceId) throw new Error('修复会话与联合轮次工作区不一致')
        await workspace.attachSession(sessionId)
        if (ctx.get('workspaceRegistry').resolveBySession(sessionId)?.id !== workspaceId) throw new Error('修复会话未能归入联合工作区')
        for (const dir of dirs) {
          const dispose = ctx.get('sandboxPolicy').registerWritableRoot(agent.session, dir)
          if (typeof dispose === 'function') grants.push(dispose)
        }
      } catch (error) {
        for (const dispose of grants) dispose()
        throw error
      }
      disposers.push(...grants)
    } else await workspace.attachSession(sessionId)
    ctx.get('sessionTitle')?.rename?.(agent.session, heading)
    lifetime.signal.throwIfAborted()
    leads.set(agent, { phase, dirs })
    return { agent, agentId: agent.id, sessionId, workspaceId: workspace?.id ?? workspaceId }
  }

  async function spawnChild({ parent, phase, worktree, text, onReady, label }) {
    lifetime.signal.throwIfAborted()
    const owner = parent?.agent ?? parent
    const lead = leads.get(owner)
    const cwd = physicalDir(worktree)
    if (!lead || phase !== lead.phase || !lead.dirs.includes(cwd)) throw new Error('项目或阶段与协调会话不符')
    const service = ctx.get('subagents')
    const maxDepth = service.resolveMaxDepth?.() ?? 1
    if (maxDepth < 1) throw new Error('宿主已禁用子 Agent')
    const childId = randomUUID()
    const identity = { agentId: childId, sessionId: childId }
    await onReady(identity)
    lifetime.signal.throwIfAborted()
    const request = { phase, cwd, roots: [cwd], child: true, protected: false }
    scopes.set(childId, request)
    let activation
    try {
      activation = await service.startActivation({ provider: 'spawn', parent: owner, childId, cwd, label,
        prompt: [{ type: 'text', text }], delivery: 'caller', maxDepth: 1, signal: lifetime.signal })
    } catch (error) {
      scopes.delete(childId)
      throw error
    }
    if (!request.protected || activation.childId !== childId || lifetime.signal.aborted) {
      await activation.dispose()
      throw new Error('项目子会话未能确认权限或身份')
    }
    running.add(activation)
    const agent = { id: childId, jointOutput: '', dispose: () => activation.dispose(), whenIdle: () => done }
    let expired = false
    const timer = setTimeout(() => {
      expired = true
      void activation.dispose().catch(() => {})
    }, (phase === 'fix' ? 45 : 19) * 60_000)
    const done = activation.result.then(result => {
      if (expired) throw new Error('联合项目子会话超时')
      if (result.stopReason !== 'completed') throw new Error(`联合项目子会话未正常完成：${result.stopReason}`)
      agent.jointOutput = result.output.filter(block => block.type === 'text').map(block => block.text).join('\n')
    }).finally(() => { clearTimeout(timer); running.delete(activation) })
    // watcher 可能晚于激活结果订阅；仍返回原始拒绝给 watcher。
    void done.catch(() => {})
    return { ...identity, agent }
  }

  async function dispose() {
    lifetime.abort()
    await Promise.allSettled([...running].map(activation => activation.dispose()))
    for (const dispose of disposers.splice(0)) dispose?.()
    scopes.clear()
    unlisten?.()
  }
  return { createLead, spawnChild, dispose }
}
