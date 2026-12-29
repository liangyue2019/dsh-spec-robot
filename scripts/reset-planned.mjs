// 仅供本机的一次性保留式重置；不注册工具、路由或启动钩子。
import { randomUUID } from 'node:crypto'
import { lstatSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { isDeepStrictEqual } from 'node:util'

const check = (ok, message) => { if (!ok) throw new Error(`重置停止：${message}`) }
const nonempty = s => typeof s === 'string' && !!s.trim()

export async function resetPlanned({ file, id, runId, projectIds, workspaceId, checkIdle }) {
  check(isAbsolute(file) && lstatSync(file).isFile() && id === 13 && nonempty(runId) && /^[a-zA-Z0-9-]{1,80}$/.test(runId)
    && nonempty(workspaceId) && typeof checkIdle === 'function', '需明确指定本机问题库、轮次、工作区和活动检查')
  check(Array.isArray(projectIds) && projectIds.length === 2 && projectIds.every(nonempty) && new Set(projectIds).size === 2, '须指定两个不同项目')
  const source = readFileSync(file, 'utf8')
  const board = JSON.parse(source)
  const matches = board.issues.filter(row => row.id === id)
  check(matches.length === 1, '问题不存在或编号重复')
  const issue = matches[0], j = issue.joint
  check(issue.status === 'doing' && !issue.pipeline && !issue.jointHistory && issue.projectId === projectIds[0]
    && j?.runId === runId && j.workspaceId === workspaceId && j.phase === 'analysis' && j.status === 'planned'
    && Number.isSafeInteger(j.round) && j.round > 0 && !j.confirmedAt && !j.approved && !j.batches
    && j.sessions && nonempty(j.sessions.analysis) && Object.keys(j.sessions).length === 1,
  '并非指定的未确认联合方案')
  check(issue.tasks?.length === 2 && j.workspacePaths?.length === 2 && Array.isArray(j.previousSessions)
    && j.previousSessions.every(nonempty), '任务或历史工作区标识不完整')
  const sessions = [j.sessions.analysis]
  for (const [index, task] of issue.tasks.entries()) {
    const p = task.pipeline
    check(task.projectId === projectIds[index] && task.status === 'doing' && nonempty(task.assignment)
      && p?.status === 'analyzed' && p.jointRunId === runId && p.projectConfig?.projectId === task.projectId
      && nonempty(p.analysisId) && nonempty(p.sessionId) && p.worktree === j.workspacePaths[index] && nonempty(p.worktree)
      && !p.fixCommit && !p.fixSessionId && !p.fixStartedAt && !p.verifySessionId && !p.verification && !p.prUrl && !p.prNumber && !p.publishedAt,
    '项目身份、任务顺序、分析状态或目录不符')
    sessions.push(p.sessionId)
  }
  check(new Set(sessions).size === 3, '会话标识重复')
  async function idle() {
    const states = await Promise.all(sessions.map(sid => checkIdle(sid)))
    check(states.every(state => state === true), '当前会话仍活跃或无法确认空闲')
  }
  const unchanged = () => check(readFileSync(file, 'utf8') === source, '问题库已变化，不覆盖新数据')
  await idle()
  unchanged()
  const backup = `${file}.before-022-${id}-${runId}.bak`
  const saved = JSON.stringify(issue, null, 2)
  writeFileSync(backup, saved, { flag: 'wx', mode: 0o600, flush: true })
  check(isDeepStrictEqual(JSON.parse(readFileSync(backup, 'utf8')), issue), '备份校验失败')
  await idle()
  issue.jointHistory = { round: j.round, workspaceId, workspacePaths: j.workspacePaths,
    previousSessions: [...new Set([...j.previousSessions, j.sessions.analysis])] }
  delete issue.joint
  for (const task of [issue, ...issue.tasks]) {
    task.status = 'open'
    delete task.pipeline
    delete task.updatedAt
  }
  const tmp = `${file}.${randomUUID()}.tmp`
  writeFileSync(tmp, JSON.stringify(board, null, 2), { flag: 'wx', mode: 0o600, flush: true })
  try {
    check(isDeepStrictEqual(JSON.parse(readFileSync(tmp, 'utf8')), board), '临时文件复检失败')
    check(readFileSync(backup, 'utf8') === saved, '备份已变化')
    unchanged()
    renameSync(tmp, file)
  } catch (error) {
    unlinkSync(tmp)
    throw error
  }
  check(isDeepStrictEqual(JSON.parse(readFileSync(file, 'utf8')), board), '写回后复检失败，需核对备份')
  return { ok: true, id, backup, status: issue.status, workspaceId, projectIds }
}
