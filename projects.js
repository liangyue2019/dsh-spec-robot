import { randomUUID } from 'node:crypto'
import { isAbsolute } from 'node:path'
import { readBody, RequestError } from './bots.js'

export const DEFAULT_PROJECT = 'default'

// 旧库按需投影；只在下一次正常写库时持久化，不根据当前绑定推断历史归属。
export function withProjects(board) {
  if (board.projects === undefined && board.botProjects === undefined) {
    board.projects = [{ id: DEFAULT_PROJECT, name: '默认项目', archived: false }]
    board.botProjects = {}
  }
  const { projects, botProjects } = board
  if (!Array.isArray(projects) || !projects.some(p => p.id === DEFAULT_PROJECT && !p.archived)
    || !botProjects || typeof botProjects !== 'object' || Array.isArray(botProjects)) {
    throw new Error('问题库项目配置损坏')
  }
  const active = new Set(projects.filter(p => !p.archived).map(p => p.id))
  if (Object.values(botProjects).some(id => !active.has(id))) throw new Error('机器人项目绑定失效')
  for (const issue of board.issues) {
    if (issue.projectId === undefined) issue.projectId = DEFAULT_PROJECT
  }
  return board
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

// 白名单构造独立策略；全局并发、工作区和凭据不属于项目。
function policy(input = {}, legacy = false) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new RequestError('项目修复配置无效。')
  const { enabled = false, testTimeoutSec = 600 } = input
  if (typeof enabled !== 'boolean') throw new RequestError('项目修复开关无效。')
  if (!Number.isInteger(testTimeoutSec) || testTimeoutSec < 1 || testTimeoutSec > 3600) {
    throw new RequestError('测试超时需为 1–3600 秒的整数。')
  }
  return {
    enabled, ...validateSource(input, { required: enabled, legacy }),
    autoAnalyze: choice(input.autoAnalyze, ['all', 'high-bug', 'off'], '自动分析规则'),
    sddMode: choice(input.sddMode, ['auto', 'off', 'on'], 'SDD 模式'),
    testCommand: text(input.testCommand, '测试命令'), testTimeoutSec,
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
    } catch (error) {
      // 不能回显旧凭据地址，也不能让坏配置阻止其他项目收集或回退到默认仓库。
      if (!(error instanceof RequestError)) throw error
      autoFix = policy()
    }
    const ready = enabled && !archived && autoFix.enabled
    return { id, name, archived, key, description, autoFix, ready, inherited }
  })
  return { projects, botProjects: board.botProjects, enabled }
}

function details(projects, body, current) {
  const name = projectName(projects, body.name, current)
  const rawKey = text(body.key, '项目标识')
  if (rawKey && !/^[a-z][a-z0-9_-]{0,23}$/i.test(rawKey)) throw new RequestError('项目标识须以字母开头，仅支持字母、数字、短横线和下划线，最多 24 位。')
  const key = rawKey.toUpperCase()
  if (key && projects.some(p => p !== current && p.key === key)) throw new RequestError('项目标识已存在。')
  const description = text(body.description, '项目说明')
  if (description.length > 500) throw new RequestError('项目说明最多 500 字。')
  const autoFix = policy(body.autoFix)
  return { name, key, description, autoFix }
}

function change({ projects, botProjects }, body, instances) {
  const { action, botId, projectId } = body
  if (action === 'create') {
    projects.push({ id: randomUUID(), ...details(projects, body), archived: false })
    return
  }
  if (action === 'bind') {
    if (!instances.has(botId)) throw new RequestError('机器人不存在，请刷新。')
    if (!projects.some(p => p.id === projectId && !p.archived)) throw new RequestError('项目不存在或已归档。')
    if (projectId === DEFAULT_PROJECT) delete botProjects[botId]
    else botProjects[botId] = projectId
    return
  }
  const project = projects.find(p => p.id === body.id)
  if (!project) throw new RequestError('项目不存在，请刷新。')
  if (action === 'edit') Object.assign(project, details(projects, body, project))
  else if (action === 'rename') project.name = projectName(projects, body.name, project)
  else if (action === 'restore') project.archived = false
  else if (action === 'archive') {
    if (project.id === DEFAULT_PROJECT) throw new RequestError('默认项目不能归档。')
    for (const [id, target] of Object.entries(botProjects)) {
      if (target !== project.id) continue
      if (instances.has(id)) throw new RequestError('请先将该项目的机器人改绑至其他项目。')
      delete botProjects[id] // 已删除的机器人不再拥有绑定
    }
    project.archived = true
  } else throw new RequestError('未知项目操作。')
}

export function projectHandler({ loadBoard, saveBoard, instances, botStore, getAutoFix = () => ({}) }) {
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
      if (!botStore.available() && ['archive', 'bind'].includes(body.action)) {
        throw new RequestError('无法确认机器人绑定，请检查机器人配置。', 503)
      }
      // 读取、校验、更新与写回必须连续，避免覆盖并发入站登记。
      const board = loadBoard()
      change(board, body, instances)
      saveBoard(board)
      send(200, projectView(board, getAutoFix()))
    } catch (error) {
      if (error instanceof RequestError) send(error.code, { error: error.message })
      else send(500, { error: `项目${req.method === 'GET' ? '读取' : '保存'}失败，请检查问题库格式和读写权限。` })
    }
  }
}
