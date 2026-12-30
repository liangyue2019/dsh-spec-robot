import { createHash, randomUUID } from 'node:crypto'
import { dirname, join, resolve } from 'node:path'
import { RequestError, readBody } from './bots.js'
import { canStartAnalysis, canStartFix, verificationIsCurrent, publishGate } from './pipelineModel.js'
import { integrationIsCurrent, leadPrompt, validateBatches, validateJointReport } from './jointModel.js'
import { reviewSchema, resolveAnswers } from './reviewModel.js'

const active = new Set(['preparing', 'analyzing', 'fixing', 'verifying', 'publishing'])
const stageStatus = { analysis: 'analyzing', fix: 'fixing', verify: 'verifying', publish: 'publishing' }
const requireState = (condition, reason) => { if (!condition) throw new RequestError(reason, 409) }
const idsOf = issue => issue.tasks.map(t => t.projectId)
// 新登记按库和问题编号定位。019 的首次协调目录已持久化，沿用它而非移动目录。
export function issueRoot(path, id, legacyRootId) {
  requireState(Number.isSafeInteger(id) && id > 0, '无效的问题编号')
  const store = resolve(path)
  const key = createHash('sha256').update(store).digest('hex').slice(0, 24)
  if (legacyRootId !== undefined) {
    requireState(typeof legacyRootId === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(legacyRootId), '无效的历史工作区标识')
  }
  return join(dirname(store), 'joint', legacyRootId ?? `${key}-issue-${id}`)
}
const allVerified = issue => issue.tasks.every(({ projectId, pipeline: p }) =>
  p?.projectConfig?.projectId === projectId && p.jointRunId === issue.joint.runId &&
  ['verified', 'pr_ready'].includes(p.status) && verificationIsCurrent(p) && p.verification.verdict === 'verified')

// Only the live coordinator can dispatch a phase. Persistent ids are evidence, not capabilities.
export function createJoint({ ctx, runtime, loadBoard, saveBoard, issueStorePath, enabled, safe, projects, busy, execute, integrate }) {
  const leads = new Map()
  const explain = e => safe(e instanceof Error ? e.message : '联合流程异常').slice(0, 1000)
  function current(run, mutate) {
    requireState(enabled() && issueStorePath() === run.path, '插件或问题库已变更')
    const board = loadBoard()
    const issue = board.issues.find(row => row.id === run.id)
    requireState(issue?.joint?.runId === run.runId && issue.joint.phase === run.phase &&
      JSON.stringify(idsOf(issue)) === JSON.stringify(run.ids), '联合轮次或项目已变化')
    if (mutate) {
      mutate(issue.joint, issue)
      issue.updatedAt = Date.now()
      saveBoard(board)
    }
    return issue
  }
  function fail(run, error) {
    try {
      current(run, (j, issue) => {
        j.status = 'failed'
        j.error = explain(error)
        for (const t of issue.tasks) {
          if (t.pipeline?.jointRunId === j.runId && t.pipeline.status === 'preparing') {
            Object.assign(t.pipeline, { status: 'failed', error: j.error })
          }
        }
      })
    } catch { /* stale/disposed: the next Host owns recovery */ }
  }
  function checkProjects(board, issue, mode) {
    const list = projects(board)
    return issue.tasks.map(t => {
      const project = list.find(p => p.id === t.projectId)
      requireState(project?.analysisReady, `${project?.name ?? t.projectId} 无可用代码来源、已归档或总开关关闭`)
      if (mode !== 'analysis') requireState(project.ready, `${project.name} 未启用项目自动修复`)
      requireState(!busy(issue.id, t.projectId), `${project.name} 正在执行其他操作`)
      return { id: project.id, name: project.name }
    })
  }
  function briefFor(issue) {
    const j = issue.joint
    return safe(JSON.stringify({ summary: j.summary, contract: j.contract, clarification: j.clarification,
      priorClarifications: issue.priorClarifications?.filter(row => idsOf(issue).includes(row.projectId)),
      answer: j.answer, questions: j.questions, reviewContext: j.reviewContext, projects: issue.tasks.map(t => ({ projectId: t.projectId,
        assignment: t.assignment, environment: t.pipeline?.environment, jointTestConfigured: !!t.pipeline?.projectConfig?.jointTestCommand,
        completed: t.pipeline?.fixCommit, files: t.pipeline?.fixFiles?.slice(0, 40) })) }, null, 2))
  }
  async function batch(run, stage, ids) {
    const issue = current(run)
    const joint = { phase: run.phase, parent: run.agent, runId: run.runId, brief: briefFor(issue), integration: run.integration }
    const results = await Promise.allSettled(ids.map(pid => execute(run.id, pid, stage, joint)))
    const latest = current(run)
    const problems = []
    for (const [i, result] of results.entries()) {
      const pid = ids[i]
      const p = latest.tasks.find(t => t.projectId === pid).pipeline
      const expected = { prepare: 'preparing', analysis: 'analyzed', fix: 'fixed', publish: 'pr_ready' }[stage]
      const terminal = stage === 'verify' && ['verify_failed', 'verify_partial', 'verified'].includes(p?.status)
      if (p?.jointRunId !== run.runId || (!terminal && (result.status === 'rejected' || !result.value?.ok || p?.status !== expected))) {
        const error = result.status === 'rejected' ? explain(result.reason) : result.value?.message || p?.error || '未完成本阶段'
        problems.push(`${run.projects.find(x => x.id === pid).name}：${error}`)
      }
    }
    requireState(!problems.length, problems.join('；'))
  }
  function output(issue) {
    const evidence = issue.joint.integration ? `联合环境实测：${JSON.stringify(issue.joint.integration)}\n` : ''
    return safe(evidence + JSON.stringify(issue.tasks.map(({ projectId, pipeline: p }) => ({ projectId, status: p.status,
      summary: (issue.joint.phase === 'analysis' ? p.summary : p.fixSummary)?.slice(0, 2000),
      implementations: p.fixReport?.implementations, spec: p.spec && { desiredBehavior: p.spec.desiredBehavior,
        acceptanceCriteria: p.spec.acceptanceCriteria, assumptions: p.spec.assumptions, openQuestions: p.spec.openQuestions },
      plan: p.plan && { rootCause: p.plan.rootCause, changeScope: p.plan.changeScope }, fixCommit: p.fixCommit,
      files: p.fixFiles, verification: p.verification && { verdict: p.verification.verdict, criteria: p.verification.criteria },
      error: p.error })), null, 2).slice(0, 48000))
  }
  async function coordinate(args, caller, signal) {
    const run = leads.get(caller?.id)
    requireState(run && run.id === args.id && run.runId === args.runId && !run.report, '非当前阶段的协调会话或已提交')
    const issue = current(run)
    requireState(issue.joint.status === stageStatus[run.phase], '当前阶段不可调度')
    if (args.action === 'dispatch') {
      requireState(!run.dispatched, '本阶段已派发，不可重复执行')
      const batches = run.phase === 'fix' ? validateBatches(args.batches, run.ids) : [run.ids]
      checkProjects(loadBoard(), issue, run.phase)
      run.dispatched = true
      if (run.phase === 'fix') current(run, j => { j.batches = batches })
      run.work = (async () => {
        if (run.phase === 'verify' && issue.joint.requiresIntegration) {
          const recheck = () => {
            requireState(!run.closed && !signal?.aborted, '联调已取消')
            const latest = current(run)
            checkProjects(loadBoard(), latest, 'verify')
            return latest
          }
          run.integration = await integrate(issue, recheck)
          recheck()
          current(run, j => { j.integration = run.integration })
          requireState(run.integration.status !== 'failed', run.integration.evidence)
        }
        for (const group of batches) {
          requireState(!run.closed && !signal?.aborted, '派发已取消，不再启动后续批次')
          await batch(run, run.phase, group)
        }
        requireState(!signal?.aborted, '本阶段已取消')
        run.finished = true
      })()
      await run.work
      return output(current(run))
    }
    requireState(args.action === 'report' && run.finished, '请先成功派发并等待全部项目返回')
    const report = validateJointReport(args, run.phase, safe)
    run.report = { summary: safe(report.summary), ...(report.contract && { contract: safe(report.contract) }),
      ...(report.review && { review: report.review, reviewVersion: randomUUID(), reviewProjects: run.ids }),
      ...(report.questions && { questions: report.questions.map(text => safe(text)) }), passed: report.passed }
    return '已接收协调结论。现在结束会话，不再调用任何工具。'
  }
  const tool = {
    name: 'spec_robot_joint', description: '仅供当前联合协调者派发本阶段所有项目子任务并等待结果，或提交统一结论。不授予确认与发布权限。',
    parameters: { type: 'object', required: ['id', 'runId', 'action'], additionalProperties: false, properties: {
      id: { type: 'integer' }, runId: { type: 'string' }, action: { type: 'string', enum: ['dispatch', 'report'] },
      batches: { type: 'array', items: { type: 'array', items: { type: 'string' } } },
      review: reviewSchema,
      summary: { type: 'string' }, contract: { type: 'string' }, questions: { type: 'array', items: { type: 'string' } }, passed: { type: 'boolean' },
    } },
    output: { schema: { type: 'object', additionalProperties: false, required: ['ok', 'summary'], properties: {
      ok: { type: 'boolean' }, summary: { type: 'string' },
    } }, render: (_, value) => [{ type: 'text', text: value.summary }] },
    async execute(args, exec) {
      try { return { ok: true, summary: await coordinate(args, exec?.agent, exec?.signal) } }
      catch (error) { return { ok: false, summary: explain(error) } }
    },
  }
  function publishCheck(issue) {
    requireState(integrationIsCurrent(issue), '本轮联合环境测试未通过或已过期，不能发布')
    requireState(issue.joint.passed === true && allVerified(issue), '必须全部完整验证并通过跨项目验收')
    for (const { pipeline: p, projectId } of issue.tasks) {
      const evidence = issue.joint.approved?.find(t => t.projectId === projectId)
      requireState(evidence && evidence.commit === p.fixCommit && evidence.analysisId === p.analysisId && evidence.repo === p.projectConfig.repoUrl,
        '验收后提交、仓库或分析代次已变化')
      if (!p.projectConfig.repoUrl || p.status === 'pr_ready') continue
      const gate = publishGate(p, { prMode: p.projectConfig.prMode })
      requireState(gate.ok, gate.message || '项目发布条件不满足')
    }
  }
  async function publish(run) {
    const issue = current(run)
    checkProjects(loadBoard(), issue, 'publish')
    publishCheck(issue)
    const pending = issue.tasks.filter(t => t.pipeline.projectConfig.repoUrl && t.pipeline.status !== 'pr_ready')
    if (!pending.length && !issue.tasks.some(t => t.pipeline.projectConfig.repoUrl)) {
      current(run, j => { j.status = 'verified' })
      return
    }
    for (const t of pending) {
      publishCheck(current(run))
      await batch(run, 'publish', [t.projectId])
    }
    current(run, j => { j.status = 'published' })
  }
  async function lead(run) {
    if (run.phase === 'analysis') await batch(run, 'prepare', run.ids)
    const issue = current(run)
    const paths = issue.tasks.map(t => t.pipeline.worktree)
    const root = issueRoot(run.path, run.id, issue.joint.legacyRootId ?? (issue.joint.round ? undefined : run.runId))
    const { agent, agentId, sessionId, workspaceId } = await runtime.createLead({ id: run.id, title: issue.title,
      phase: run.phase, paths, root, workspaceId: issue.joint.workspaceId, round: issue.joint.round ?? 1,
      previousPaths: issue.joint.workspacePaths, knownSessions: issue.joint.previousSessions })
    requireState(agent?.id && agent.id === agentId && sessionId && typeof agent.whenIdle === 'function', '协调会话身份或等待能力不可用')
    run.agent = agent
    leads.set(agentId, run)
    let timer
    let idle = false
    try {
      const fresh = current(run, j => {
        j.status = stageStatus[run.phase]
        j.sessions[run.phase] = sessionId
        if (workspaceId) j.workspaceId = workspaceId
        if (run.phase === 'analysis') j.workspacePaths = paths
      })
      const controller = ctx.get('sessionController')
      await controller.prompt({ sessionId, requestId: randomUUID(), mode: 'queue',
        content: [{ type: 'text', text: safe(leadPrompt(fresh, run.projects)) }] }, new AbortController().signal)
      await Promise.race([agent.whenIdle(), new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('协调阶段超时，已停止后续调度。')), 60 * 60_000)
      })])
      idle = true
    } finally {
      clearTimeout(timer)
      run.closed = true
      leads.delete(agentId)
      try { await run.work } finally {
        if (idle && run.phase === 'fix') {
          try {
            current(run)
            await runtime.collectFix({ agent, sessionId, workspaceId, root })
          } catch (error) {
            // 展示归集失败不能触发重新修复，也不能跳过接下来的独立验证。
            const warning = `修复会话未归集：${explain(error)}`
            current(run, j => { j.workspaceWarning = warning })
            ctx.logger?.warn?.(warning)
          }
        }
      }
    }
    requireState(run.report && run.finished, '协调会话结束但未提交完整结论，请检查会话。')
    if (run.phase === 'analysis') {
      current(run, j => Object.assign(j, run.report, { status: 'planned' }))
    } else if (run.phase === 'fix') {
      current(run, j => Object.assign(j, { phase: 'verify', status: 'verifying', fixSummary: run.report.summary }))
      return start({ ...run, phase: 'verify' })
    } else {
      const result = current(run)
      const integration = result.joint.integration
      const partial = (integration?.status === 'missing' || result.tasks.some(t => t.pipeline.status === 'verify_partial')) &&
        integration?.status !== 'failed' && !result.tasks.some(t => t.pipeline.status === 'verify_failed')
      const pass = run.report.passed && allVerified(result) && integrationIsCurrent(result)
      current(run, j => {
        j.verification = run.report.summary
        j.passed = Boolean(pass)
        if (!pass) {
          j.status = partial ? 'partial' : 'failed'
          j.error = partial ? '存在部分验证，未发布。' : '项目验证或联合验收失败，未发布。'
          return
        }
        j.approved = result.tasks.map(({ projectId, pipeline: p }) => ({ projectId, commit: p.fixCommit, analysisId: p.analysisId, repo: p.projectConfig.repoUrl }))
        Object.assign(j, { phase: 'publish', status: 'publishing' })
      })
      if (pass) start({ ...run, phase: 'publish' })
    }
  }
  function start({ id, path, ids, projects, phase, runId }) {
    const run = { id, path, ids, projects, phase, runId }
    const work = phase === 'publish' ? publish(run) : lead(run)
    void work.catch(e => fail(run, e))
  }
  function request({ id, action, runId, clarification, confirm, decisions, reviewVersion }) {
    requireState(enabled(), '请先启用插件工具')
    const board = loadBoard()
    const issue = board.issues.find(i => i.id === id)
    requireState(issue?.tasks?.length > 1, '仅支持多项目问题')
    const old = issue.joint
    requireState(old?.runId === runId && !active.has(old?.status), '方案已过期或任务正在执行，请刷新')
    const phase = { analyze: 'analysis', fix: 'fix', publish: 'publish' }[action]
    requireState(typeof phase === 'string', '无效的联合操作')
    requireState(clarification === undefined || (typeof clarification === 'string' && clarification.length <= 1000), '补充说明最多 1000 字')
    const list = checkProjects(board, issue, phase)
    let text = safe(clarification?.trim() || '')
    let answers = {}
    if (old?.review && (phase === 'fix' || decisions !== undefined || reviewVersion !== undefined)) {
      requireState(issue.status === 'doing' && issue.tasks.every(t => t.status === 'doing') && JSON.stringify(idsOf(issue)) === JSON.stringify(old.reviewProjects), '项目范围或状态已变化，请重新审阅。')
    }
    if (phase === 'fix' || decisions !== undefined || reviewVersion !== undefined) {
      requireState(old && phase !== 'publish', '此操作不接受方案答复。')
      answers = resolveAnswers(old, { reviewVersion, decisions, clarification }, safe, phase === 'fix')
      text = answers.answer
      if (phase === 'analysis') requireState(text, '请先补充信息。')
    }
    if (phase === 'analysis') {
      requireState(old ? ['planned', 'failed', 'partial'].includes(old.status) && old.phase !== 'publish'
        : issue.tasks.every(t => !t.pipeline && ['open', 'doing'].includes(t.status)), '已有独立进度、待审核或已完成，无法开始联合分析')
      requireState(issue.tasks.every(t => canStartAnalysis(t.pipeline)), '存在正在处理或已发布的任务')
      const history = old ?? issue.jointHistory
      issue.joint = { runId: randomUUID(), phase, status: 'preparing', sessions: {}, clarification: text, startedAt: Date.now(), requiresIntegration: true,
        ...(answers.reviewContext && {reviewContext: answers.reviewContext}),
        round: (history?.round ?? (old ? 1 : 0)) + 1, workspaceId: history?.workspaceId,
        workspacePaths: history?.workspacePaths ?? (old?.workspaceId ? issue.tasks.map(t => t.pipeline?.worktree) : undefined),
        previousSessions: [...new Set([...(history?.previousSessions ?? []), ...Object.values(old?.sessions ?? {})])],
        legacyRootId: old?.legacyRootId ?? (old?.workspaceId && !old.round ? old.runId : undefined) }
      delete issue.jointHistory
    } else if (phase === 'fix') {
      requireState(old?.requiresIntegration === true, '旧方案未包含联合环境测试，请重新联合分析。')
      requireState(old?.status === 'planned' && confirm === true && issue.tasks.every(t => t.pipeline?.jointRunId === runId &&
        t.pipeline.status === 'analyzed' && canStartFix(t.pipeline)), '请先审阅并确认最新的完整方案')
      Object.assign(old, { phase, status: 'fixing', ...answers, confirmedAt: Date.now() })
    } else {
      requireState(old?.phase === 'publish' && ['verified', 'failed'].includes(old.status), '暂不能发布')
      publishCheck(issue)
      Object.assign(old, { status: 'publishing', error: undefined })
    }
    issue.updatedAt = Date.now()
    saveBoard(board)
    start({ id, path: issueStorePath(), ids: idsOf(issue), projects: list, phase, runId: issue.joint.runId })
    return { ok: true, runId: issue.joint.runId, message: '已启动联合流程' }
  }
  async function handler(req, res) {
    const send = (status, value) => {
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
      res.end(JSON.stringify(value))
    }
    try {
      if (req.method !== 'POST') throw new RequestError('请使用 POST。', 405)
      send(200, request(await readBody(req)))
    } catch (error) { send(error instanceof RequestError ? error.code : 400, { ok: false, message: explain(error) }) }
  }
  function recover() {
    const board = loadBoard()
    let dirty = false
    for (const issue of board.issues) {
      const j = issue.joint
      if (!j || !active.has(j.status)) continue
      j.status = 'failed'
      j.error = '协调流程中断，未自动继续。请确认会话已停止并检查工作区。'
      for (const t of issue.tasks) {
        if (['preparing', 'analyzing', 'fixing'].includes(t.pipeline?.status)) {
          t.pipeline.status = t.pipeline.status === 'fixing' ? 'fix_failed' : 'failed'
          t.pipeline.error = j.error
        }
      }
      dirty = true
    }
    if (dirty) saveBoard(board)
  }
  return { handler, tool, recover, analyze: (id, clarification) => request({ id, action: 'analyze', clarification }) }
}
