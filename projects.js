import { randomUUID } from 'node:crypto'
import { dirname, isAbsolute, join, parse, relative, resolve, sep } from 'node:path'
import { lstatSync, readdirSync, realpathSync } from 'node:fs'
import { readBody, RequestError } from './bots.js'

export const DEFAULT_PROJECT = 'default'

// 旧库按需投影；只在下一次正常写库时持久化，不根据当前绑定推断历史归属。
export function withProjects(board) {
  if (board.projects === undefined && board.botProjects === undefined) {
    board.projects = [{ id: DEFAULT_PROJECT, name: '默认项目', archived: false }]
    board.botProjects = {}
  }
  if (board.botRoutes === undefined) board.botRoutes = {}
  const { projects, botProjects, botRoutes } = board
  if (!Array.isArray(projects) || !projects.some(p => p.id === DEFAULT_PROJECT && !p.archived)
    || !botProjects || typeof botProjects !== 'object' || Array.isArray(botProjects)
    || !botRoutes || typeof botRoutes !== 'object' || Array.isArray(botRoutes)) {
    throw new Error('问题库项目配置损坏')
  }
  const active = new Set(projects.filter(p => !p.archived).map(p => p.id))
  if (Object.values(botProjects).some(id => !active.has(id))) throw new Error('机器人项目绑定失效')
  for (const [botId, route] of Object.entries(botRoutes)) {
    if (!botId || Object.hasOwn(botProjects, botId)) throw new Error('机器人路由与旧绑定冲突')
    botRoutes[botId] = checkedRoute(route, active)
  }
  for (const issue of board.issues) {
    if (issue.projectId === undefined) issue.projectId = DEFAULT_PROJECT
    if (issue.tasks !== undefined) {
      const tasks = issue.tasks
      if (!Array.isArray(tasks) || tasks.length < 2 || issue.projectId !== tasks[0]?.projectId || issue.pipeline
        || tasks.some(t => !t || !projects.some(p => p.id === t.projectId) || !['open', 'doing', 'review', 'done'].includes(t.status))
        || new Set(tasks.map(t => t.projectId)).size !== tasks.length) throw new Error('问题项目任务损坏')
    }
  }
  return board
}

// 显式 projectIds: [] 必须保留：仅缺少路由时才兼容旧实例的单项/默认归属。
export function effectiveRoute(board, botId) {
  if (board.botRoutes && Object.hasOwn(board.botRoutes, botId)) return board.botRoutes[botId]
  const id = Object.hasOwn(board.botProjects, botId) ? board.botProjects[botId] : DEFAULT_PROJECT
  return { projectIds: [id], defaultProjectId: null, groups: [] }
}

function checkedIds(ids, allowed, label) {
  if (!Array.isArray(ids) || ids.some(id => typeof id !== 'string' || !allowed.has(id)) || new Set(ids).size !== ids.length) {
    throw new RequestError(`${label}不存在、已失效或重复，请刷新后重试。`)
  }
  return ids
}

function checkedRoute(route, active) {
  const projectIds = checkedIds(route?.projectIds, active, '关联项目')
  const { defaultProjectId, groups } = route
  const allowed = new Set(projectIds)
  if (defaultProjectId !== null && !allowed.has(defaultProjectId)) throw new RequestError('默认项目须在关联项目中。')
  if (!Array.isArray(groups)) throw new RequestError('请提交群聊路由列表。')
  const seen = new Set()
  const rules = groups.map(group => {
    const groupId = text(group?.groupId, '群 ID')
    if (!groupId || seen.has(groupId)) throw new RequestError('群 ID 不能为空或重复。')
    seen.add(groupId)
    const ids = checkedIds(group.projectIds, allowed, '群聊范围内的项目')
    if (!ids.length) throw new RequestError('每个群聊至少要有一个允许的项目。')
    return { groupId, projectIds: ids }
  })
  return { projectIds, defaultProjectId, groups: rules }
}

function setRoute(board, botId, route) {
  delete board.botProjects[botId]
  board.botRoutes[botId] = route
}

// 从项目侧维护关联时，不改动机器人在其他项目上的默认项和群范围。
function updateMembership(board, project, botIds, instances) {
  if (botIds === undefined) return
  const selected = new Set(checkedIds(botIds, instances, '机器人'))
  if (project.archived && selected.size) throw new RequestError('请先恢复已归档项目。')
  for (const id of instances.keys()) {
    const route = effectiveRoute(board, id)
    const linked = route.projectIds.includes(project.id)
    if (linked === selected.has(id)) continue
    if (!linked) {
      setRoute(board, id, { ...route, projectIds: [...route.projectIds, project.id] })
      continue
    }
    const without = ids => ids.filter(item => item !== project.id)
    const groups = route.groups.map(group => ({ ...group, projectIds: without(group.projectIds) }))
    if (groups.some(group => !group.projectIds.length)) {
      throw new RequestError('解除关联会清空群聊范围，请先在机器人路由中修改或移除对应群规则。')
    }
    setRoute(board, id, {
      projectIds: without(route.projectIds),
      defaultProjectId: route.defaultProjectId === project.id ? null : route.defaultProjectId,
      groups,
    })
  }
}

function knownGroups(issues) {
  const groups = new Map()
  for (const { botId, conversation } of issues) {
    if (!botId || typeof conversation !== 'string' || !conversation.startsWith('group:')) continue
    const id = conversation.slice('group:'.length)
    if (!id) continue
    if (!groups.has(botId)) groups.set(botId, new Set())
    groups.get(botId).add(id)
  }
  return Object.fromEntries([...groups].map(([id, groupIds]) => [id, [...groupIds]]))
}

function projectName(projects, value, except) {
  const name = typeof value === 'string' ? value.trim() : ''
  if (!name || name.length > 64 || /[\u0000-\u001f]/.test(name)) throw new RequestError('请输入 1–64 字的单行项目名称。')
  if (projects.some(p => p !== except && p.name.toLowerCase() === name.toLowerCase())) {
    throw new RequestError('项目名称已存在，请检查已归档项目。')
  }
  return name
}

function text(value = '', label) {
  if (typeof value !== 'string' || value.includes('\0')) throw new RequestError(`${label}格式无效。`)
  return value.trim()
}

function choice(value, allowed, label) {
  if (value === undefined) return allowed[0]
  if (!allowed.includes(value)) throw new RequestError(`${label}无效。`)
  return value
}

// 限制为无凭据 HTTPS 和 SSH（含 Git 常用的 SCP 简写）。不要把原始输入拼进错误。
function validRemote(value) {
  if (/[\s\\?#\u0000-\u001f]/.test(value)) return false
  if (/^git@[a-z\d][a-z\d.-]*:[^:@/][^:@]*$/i.test(value)) return true
  if (!/^(?:https|ssh):\/\/[^/]+\//i.test(value) || !URL.canParse(value)) return false
  const url = new URL(value)
  return Boolean(url.hostname && !url.hostname.startsWith('-') && url.pathname.length > 1 && !url.password
    && (!value.includes('@') || (url.protocol === 'ssh:' && url.username === 'git')))
}

/** 检测和项目保存共用同一套 Git 来源约束，未启用时允许只收集问题。 */
export function validateSource(source, { required = true, legacy = false } = {}) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) throw new RequestError('仓库配置无效。')
  const repoUrl = text(source.repoUrl, '仓库地址')
  const localPath = text(source.localPath, '本地目录')
  if (repoUrl && !(legacy && isAbsolute(repoUrl)) && !validRemote(repoUrl)) {
    throw new RequestError('请使用不含凭据的 HTTPS 或 SSH 仓库地址，本地路径请填入本地目录。')
  }
  if (localPath && !isAbsolute(localPath)) throw new RequestError('本地目录必须是绝对路径。')
  if (required && !repoUrl && !localPath) throw new RequestError('请填写仓库地址或本地目录。')
  const baseBranch = text(source.baseBranch, '基线分支')
  if (baseBranch && (baseBranch === 'HEAD' || baseBranch.startsWith('-') || baseBranch.endsWith('.')
    || /[\u0000-\u0020\u007f~^:?*\[\\]|\.\.|@\{/.test(baseBranch)
    || baseBranch.split('/').some(part => !part || part.startsWith('.') || part.endsWith('.lock')))) {
    throw new RequestError('基线分支名称无效。')
  }
  const deployRef = choice(source.deployRef, ['latest-commit', 'latest-tag', 'tag-pattern'], '部署基准')
  const tagPattern = text(source.tagPattern, '标签正则')
  if (deployRef === 'tag-pattern' && !tagPattern) throw new RequestError('请填写标签正则。')
  if (tagPattern) {
    try { new RegExp(tagPattern) } catch { throw new RequestError('标签正则无效。') }
  }
  return { repoUrl, localPath, baseBranch, deployRef, tagPattern }
}

// 不在保存项目时创建目录。检查已存在的父级，避免目录链接把缓存引回源仓库。
export function checkCodeDirectory(path) {
  for (let dir = path; ; dir = dirname(dir)) {
    let stat
    try { stat = lstatSync(dir, { throwIfNoEntry: false }) }
    catch { throw new RequestError('无法访问代码保存路径，请检查目录和权限。') }
    if (stat && (!stat.isDirectory() || stat.isSymbolicLink())) {
      throw new RequestError('代码保存路径必须是普通目录，不能是文件或目录链接。')
    }
    if (dirname(dir) === dir) break
  }
}

function contains(parent, child) {
  const rel = relative(parent, child)
  return !isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${sep}`)
}

function codeDirectory(value, localPath) {
  const path = text(value, '代码保存路径')
  if (!path) return ''
  if (!isAbsolute(path) || (process.platform === 'win32' && !/^[a-z]:[\\/]/i.test(path))) {
    throw new RequestError('代码保存路径请填写本机绝对目录。')
  }
  const normalized = resolve(path)
  if (normalized === parse(normalized).root || /[\r\n]/.test(path)) throw new RequestError('请选择磁盘根目录以外的代码保存目录。')
  if (localPath) {
    if (contains(localPath, normalized) || contains(join(normalized, 'dsh-spec-robot'), localPath)) {
      throw new RequestError('代码保存目录与本地源仓库重叠，请选择其他目录。')
    }
  }
  return normalized
}

export function checkCodeSource({ localPath, codePath }) {
  if (!codePath || !localPath) return
  let actual
  try { actual = realpathSync(localPath) }
  catch (error) {
    if (error.code === 'ENOENT') return
    throw new RequestError('无法确认本地源仓库位置，请检查路径和权限。')
  }
  codeDirectory(codePath, actual)
}

// 白名单构造独立策略；全局并发和凭据不属于项目。
function policy(input = {}, legacy = false, previousJointCommand) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new RequestError('项目修复配置无效。')
  const { enabled = false, testTimeoutSec = 600 } = input
  if (typeof enabled !== 'boolean') throw new RequestError('项目修复开关无效。')
  if (!Number.isInteger(testTimeoutSec) || testTimeoutSec < 1 || testTimeoutSec > 3600) {
    throw new RequestError('测试超时需为 1–3600 秒的整数。')
  }
  const source = validateSource(input, { required: enabled, legacy })
  const codePath = codeDirectory(input.codePath, source.localPath)
  // 旧客户端省略字段时延续已保存命令；显式提交空串才清除。全局策略不继承联调命令。
  const { jointTestCommand: raw = previousJointCommand } = input
  const jointTestCommand = legacy ? '' : text(raw, '联合测试命令')
  if (jointTestCommand.length > 4096 || /[\r\n]/.test(jointTestCommand)) {
    throw new RequestError('联合测试命令须为单行，最多 4096 个字符。')
  }
  return {
    enabled, ...source, ...(codePath ? { codePath } : {}),
    autoAnalyze: choice(input.autoAnalyze, ['all', 'high-bug', 'off'], '自动分析规则'),
    sddMode: choice(input.sddMode, ['auto', 'off', 'on'], 'SDD 模式'),
    testCommand: text(input.testCommand, '测试命令'), testTimeoutSec,
    ...(jointTestCommand && { jointTestCommand }),
    prMode: choice(input.prMode, ['compare-link', 'api', 'gh'], '发布方式'),
  }
}

export function projectView(board, globalAutoFix = {}) {
  const enabled = globalAutoFix.enabled === true
  const projects = board.projects.map(({ id, name, archived, key = '', description = '', autoFix: stored }) => {
    const inherited = id === DEFAULT_PROJECT && stored === undefined
    let autoFix
    try {
      autoFix = policy(inherited ? globalAutoFix : stored, inherited)
      if (stored?.layoutVersion === 2) autoFix.layoutVersion = 2
    } catch (error) {
      // 不能回显旧凭据地址，也不能让坏配置阻止其他项目收集或回退到默认仓库。
      if (!(error instanceof RequestError)) throw error
      autoFix = policy()
    }
    autoFix.codePath ??= '' // 即使未配置也声明支持，旧 Host 不会回传此字段。
    const analysisReady = enabled && !archived && Boolean(autoFix.repoUrl || autoFix.localPath)
    const ready = analysisReady && autoFix.enabled
    return { id, name, archived, key, description, autoFix, ready, analysisReady, inherited, layoutSupported: true, jointTestSupported: true }
  })
  return { projects, botProjects: board.botProjects, botRoutes: board.botRoutes, knownGroups: knownGroups(board.issues), enabled }
}

function overlaps(a, b) {
  return !!a && !!b && (contains(a, b) || contains(b, a))
}

// 旧默认项目可能将本地路径直接保存在 repoUrl。比较实际目录也要覆盖目录链接。
function localSource(config) {
  const path = config?.localPath || config?.repoUrl
  if (typeof path !== 'string' || !isAbsolute(path)) return ''
  try { return realpathSync(path) }
  catch (error) {
    if (error.code === 'ENOENT') return resolve(path)
    throw new RequestError('无法核实本地来源路径，请检查权限。')
  }
}

function validateBinding(projects, body, current, next, projectId, global, validateLayout) {
  const effective = p => p?.autoFix ?? (p?.id === DEFAULT_PROJECT ? global : {})
  const old = effective(current)
  const root = next.codePath
  const moved = root && (!old.codePath || relative(old.codePath, root) !== '')
  const wasConfigured = !!(old.repoUrl || old.localPath)
  const sourceChanged = (old.repoUrl || '') !== next.repoUrl || (old.localPath || '') !== next.localPath
  const migrate = body.migrateLayout === true
  if (root) checkCodeDirectory(root)
  if (migrate) {
    if (!current || old.layoutVersion === 2 || !moved || overlaps(root, old.codePath)) {
      throw new RequestError('切换新版布局须为旧项目选择独立的新空目录。')
    }
    if (lstatSync(root, { throwIfNoEntry: false }) && readdirSync(root).length) {
      throw new RequestError('切换新版布局仅允许新建或空目录，不会移动旧文件。')
    }
  }
  // 版本由持久化策略和明确的迁移动作决定，忽略浏览器提交的版本号。
  if (!current || old.layoutVersion === 2 || migrate || (!wasConfigured && !old.codePath && (next.localPath || next.repoUrl || root))) {
    next.layoutVersion = 2
  } else if (moved) {
    throw new RequestError('请选择切换新版布局并确认后再变更代码保存目录。')
  }
  if (!next.layoutVersion && !sourceChanged) return // 保留旧版共享根和已有源绑定。
  if (root && old.layoutVersion === 2 && !moved && wasConfigured && sourceChanged) {
    throw new RequestError('仓库来源已变化，请选择新的代码保存目录。')
  }
  const source = localSource(next)
  if (overlaps(root, source) || (moved && overlaps(root, old.codePath))) {
    throw new RequestError('代码保存路径不能与本地源仓库或原目录重叠。')
  }
  for (const project of projects) {
    if (project === current) continue
    const other = effective(project)
    if (overlaps(root, other.codePath) || overlaps(source, other.codePath) || (root && overlaps(root, localSource(other)))) {
      throw new RequestError('代码保存目录与其他项目的保存路径或本地来源重叠。')
    }
  }
  validateLayout({ ...next, projectId })
}

function details(projects, body, current, projectId, global, validateLayout) {
  const name = projectName(projects, body.name, current)
  const rawKey = text(body.key, '项目标识')
  if (rawKey && !/^[a-z][a-z0-9_-]{0,23}$/i.test(rawKey)) throw new RequestError('项目标识须以字母开头，仅支持字母、数字、短横线和下划线，最多 24 位。')
  const key = rawKey.toUpperCase()
  if (key && projects.some(p => p !== current && p.key === key)) throw new RequestError('项目标识已存在。')
  const description = text(body.description, '项目说明')
  if (description.length > 500) throw new RequestError('项目说明最多 500 字。')
  const autoFix = policy(body.autoFix, false, current?.autoFix?.jointTestCommand)
  if (body.autoFix?.codePath === undefined && current?.autoFix?.codePath) {
    autoFix.codePath = codeDirectory(current.autoFix.codePath, autoFix.localPath)
  }
  validateBinding(projects, body, current, autoFix, projectId, global, validateLayout)
  if (autoFix.codePath && !autoFix.layoutVersion) checkCodeDirectory(join(autoFix.codePath, 'dsh-spec-robot'))
  checkCodeSource(autoFix)
  return { name, key, description, autoFix }
}

function change(board, body, instances, global, validateLayout) {
  const { projects, botProjects, botRoutes } = board
  const { action, botId, projectId } = body
  if (action === 'create') {
    const id = randomUUID()
    const project = { id, ...details(projects, body, undefined, id, global, validateLayout), archived: false }
    updateMembership(board, project, body.botIds, instances)
    projects.push(project)
    return
  }
  if (action === 'assign') {
    const issue = Number.isSafeInteger(body.id) && body.id > 0 && board.issues.find(row => row.id === body.id)
    if (!issue || issue.projectId !== null || issue.pipeline != null) throw new RequestError('只能分配尚未归属且没有流水线的问题，请刷新后重试。')
    if (!projects.some(p => p.id === projectId && !p.archived)) throw new RequestError('项目不存在或已归档。')
    issue.projectId = projectId
    issue.updatedAt = Date.now()
    delete issue.routingReason
    return issue
  }
  if (action === 'route') {
    if (!instances.has(botId)) throw new RequestError('机器人不存在，请刷新。')
    const active = new Set(projects.filter(p => !p.archived).map(p => p.id))
    setRoute(board, botId, checkedRoute(body, active))
    return
  }
  if (action === 'bind') {
    if (!instances.has(botId)) throw new RequestError('机器人不存在，请刷新。')
    if (Object.hasOwn(botRoutes, botId)) throw new RequestError('已有项目路由，请刷新后在机器人路由中修改。')
    if (!projects.some(p => p.id === projectId && !p.archived)) throw new RequestError('项目不存在或已归档。')
    if (projectId === DEFAULT_PROJECT) delete botProjects[botId]
    else botProjects[botId] = projectId
    return
  }
  const project = projects.find(p => p.id === body.id)
  if (!project) throw new RequestError('项目不存在，请刷新。')
  if (action === 'edit') {
    Object.assign(project, details(projects, body, project, project.id, global, validateLayout))
    updateMembership(board, project, body.botIds, instances)
  } else if (action === 'rename') project.name = projectName(projects, body.name, project)
  else if (action === 'restore') project.archived = false
  else if (action === 'archive') {
    if (project.id === DEFAULT_PROJECT) throw new RequestError('默认项目不能归档。')
    for (const id of [...Object.keys(botProjects), ...Object.keys(botRoutes)]) {
      if (!effectiveRoute(board, id).projectIds.includes(project.id)) continue
      if (instances.has(id)) throw new RequestError('请先解除该项目与机器人的关联。')
      delete botProjects[id] // 已删除的机器人不再拥有绑定
      delete botRoutes[id]
    }
    project.archived = true
  } else throw new RequestError('未知项目操作。')
}

export function projectHandler({ loadBoard, saveBoard, instances, botStore, getAutoFix = () => ({}), validateLayout = () => {} }) {
  return async (req, res) => {
    const send = (status, body) => {
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
      res.end(JSON.stringify(body))
    }
    try {
      if (req.method === 'GET') return send(200, projectView(loadBoard(), getAutoFix()))
      if (req.method !== 'POST') throw new RequestError('仅支持 GET 或 POST。', 405)
      const body = await readBody(req)
      await botStore.start()
      if (!botStore.available() && (body.botIds !== undefined || ['archive', 'bind', 'route'].includes(body.action))) {
        throw new RequestError('无法确认机器人绑定，请检查机器人配置。', 503)
      }
      // 读取、校验、更新与写回必须连续，避免覆盖并发入站登记。
      const board = loadBoard()
      const issue = change(board, body, instances, getAutoFix() ?? {}, validateLayout)
      saveBoard(board)
      send(200, { ...projectView(board, getAutoFix()), issue })
    } catch (error) {
      if (error instanceof RequestError) send(error.code, { error: error.message })
      else send(500, { error: `项目${req.method === 'GET' ? '读取' : '保存'}失败，请检查问题库格式和读写权限。` })
    }
  }
}
