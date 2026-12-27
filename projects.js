import { randomUUID } from 'node:crypto'
import { readBody, RequestError } from './bots.js'

export const DEFAULT_PROJECT = 'default'
export const collectionOnly = { ok: false, message: '该项目仅支持收集和跟踪问题，不能使用默认项目的代码仓库。' }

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

function change({ projects, botProjects }, body, instances) {
  const { action, botId, projectId } = body
  if (action === 'create') {
    projects.push({ id: randomUUID(), name: projectName(projects, body.name), archived: false })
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
  if (action === 'rename') project.name = projectName(projects, body.name, project)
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

export function projectHandler({ loadBoard, saveBoard, instances, botStore }) {
  return async (req, res) => {
    const send = (status, body) => {
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
      res.end(JSON.stringify(body))
    }
    try {
      if (req.method !== 'POST') throw new RequestError('仅支持 POST。', 405)
      const body = await readBody(req)
      await botStore.start()
      if (!botStore.available() && ['archive', 'bind'].includes(body.action)) {
        throw new RequestError('无法确认机器人绑定，请检查机器人配置。', 503)
      }
      // 读取、校验、更新与写回必须连续，避免覆盖并发入站登记。
      const board = loadBoard()
      change(board, body, instances)
      saveBoard(board)
      send(200, { projects: board.projects, botProjects: board.botProjects })
    } catch (error) {
      if (error instanceof RequestError) send(error.code, { error: error.message })
      else send(500, { error: '项目保存失败，请检查问题库格式和读写权限。' })
    }
  }
}
