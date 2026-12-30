/**
 * 面板流水线按钮/标签纯逻辑的离线测试。
 * 运行：node test/pipeline-view.mjs
 *
 * Node 22 直接按类型剥除 import 纯 TS 模块（同 test/settings-model.mjs），不需要编译。
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as view from '../src/client/pipelineView.ts'
import {
  briefFeatures,
  briefIsCurrent,
  briefSummary,
  criterionStatusLabel,
  feedbackForDisplay,
  filterBoard,
  platformLabel,
  reviewAction,
  reviewItems,
  panelActions,
  pipelineStatusLabel,
  sddChangesForDisplay,
  specChangesForDisplay,
  verificationIsCurrent,
  verificationVerdictLabel,
  channelStatuses,
  diagnosticCards,
} from '../src/client/pipelineView.ts'

const checks = []
function check(name, fn) { checks.push([name, fn]) }

function jointFixture(joint) {
  const projects = ['前端', '后端'].map((name, i) => ({ id: `p${i}`, name, ready: true, analysisReady: true }))
  const tasks = projects.map(({ id }) => ({ projectId: id, status: 'open' }))
  const issue = { id: 12, projectId: 'p0', status: 'open', tasks, joint }
  return { issue, tasks, projects, board: { jointSupported: true, rematchSupported: true, issues: [issue], projects } }
}

check('019 联合入口按整单判断，不将局部视图、既有进度或单项目误作新联合轮次', () => {
  const { board, issue, tasks } = jointFixture()
  const visible = filterBoard([issue], '', 'all', 'p0').issues[0]
  assert.equal(visible.tasks.length, 1)
  const model = view.jointView(board, visible.id)
  assert.deepEqual(model.names, ['前端', '后端'])
  assert.equal(model.analyze, true)
  assert.equal(model.fix, false)
  assert.deepEqual(view.jointBody(model, 'analyze'), { id: 12, action: 'analyze' })
  assert.equal(view.jointView({ ...board, jointSupported: false }, 12).analyze, false)
  assert.equal(view.jointView({ ...board, issues: [{ ...issue, tasks: undefined }] }, 12), undefined)
  tasks[1].status = 'doing'
  assert.equal(view.jointView(board, 12).analyze, true)
  for (const status of ['review', 'done']) {
    tasks[1].status = status
    const blocked = view.jointView(board, visible.id)
    assert.equal(blocked.analyze, false)
    assert.match(blocked.block, /后端/)
    assert.throws(() => view.jointBody(blocked, 'analyze'))
  }
  tasks[1].status = 'open'
  tasks[1].pipeline = { status: 'analyzed' }
  assert.equal(view.jointView(board, 12), undefined)
})

check('025 联调命令仅可配置在一个成员；变更不影响已有快照，缺失不阻止确认', () => {
  const { board, projects, issue, tasks } = jointFixture()
  for (const p of projects) p.jointTestSupported = true
  assert.equal(view.jointView(board, 12).analyze, true)
  assert.match(view.jointView(board, 12).testWarning, /未配置联合测试命令/)
  projects[1].autoFix = { jointTestCommand: 'node integration.mjs' }
  assert.equal(view.jointView(board, 12).testWarning, '')
  projects[0].autoFix = { jointTestCommand: 'node duplicate.mjs' }
  assert.match(view.jointView(board, 12).testWarning, /前端、后端/)
  issue.joint = { runId: 'now', status: 'planned', phase: 'analysis', requiresIntegration: true }
  for (const task of tasks) task.pipeline = { status: 'analyzed', jointRunId: 'now', projectConfig: {} }
  const planned = view.jointView(board, 12)
  assert.equal(planned.fix, true)
  assert.match(planned.testWarning, /未配置联合测试命令.*重新联合分析/)
  tasks[0].pipeline.projectConfig.jointTestCommand = 'node integration.mjs'
  assert.equal(view.jointView(board, 12).testWarning, '')
})

check('025 新轮次重试发布要求联调回执覆盖本轮全部项目、分析、提交与证据', () => {
  const { board, issue, tasks } = jointFixture({ runId: 'now', status: 'failed', phase: 'publish', passed: true, requiresIntegration: true })
  for (const t of tasks) t.pipeline = { status: 'verified', analysisId: 'a', fixCommit: 'c', jointRunId: 'now',
    projectConfig: { repoUrl: 'remote', projectId: t.projectId }, verification: { analysisId: 'a', fixCommit: 'c', verdict: 'verified' } }
  issue.joint.approved = tasks.map(({ projectId }) => ({ projectId, analysisId: 'a', commit: 'c', repo: 'remote' }))
  const projects = issue.joint.approved.map(row => ({ ...row, evidence: '联调参与证明' }))
  for (const t of tasks) t.pipeline.verification.testRun = { source:'joint', runId:'now', commit:'c', status:'passed', ran:true }
  const integration = { runId: 'now', status: 'passed', evidence: '业务场景通过', projects }
  const canRetry = () => view.jointView(board, 12).publish
  assert.equal(canRetry(), false)
  for (const patch of [{ status:'failed' }, { runId:'old' }, { evidence:' ' }, { projects:[] }, { projects:[...projects, projects[0]] },
    ...[{ projectId:'p1' }, { commit:'old' }, { analysisId:'stale' }, { evidence:' ' }].map(changes => ({ projects:[{ ...projects[0], ...changes }, projects[1]] }))]) {
    issue.joint.integration = { ...integration, ...patch }
    assert.equal(canRetry(), false)
  }
  issue.joint.integration = integration
  assert.equal(canRetry(), true)
  tasks[0].pipeline.verification.testRun.runId = 'old'
  assert.equal(canRetry(), false)
})

check('019 确认绑定当前轮次与全部项目权限；补充重分析不授权修复', () => {
  const { board, projects, tasks } = jointFixture({ runId: 'now', status: 'planned', phase: 'analysis' })
  assert.equal(view.jointView(board, 12).fix, false)
  for (const task of tasks) task.pipeline = { status: 'analyzed', jointRunId: 'now' }
  const model = view.jointView(board, 12)
  assert.equal(model.fix, true)
  assert.deepEqual(view.jointBody(model, 'fix', 'now', ' 弹窗 '), { id: 12, action: 'fix', runId: 'now', confirm: true, clarification: '弹窗' })
  assert.deepEqual(view.jointBody(model, 'analyze', 'now', ' 弹窗 '), { id: 12, action: 'analyze', runId: 'now', clarification: '弹窗' })
  assert.throws(() => view.jointBody(model, 'fix', 'past'))
  assert.throws(() => view.jointBody(model, 'fix'))
  assert.throws(() => view.jointBody(model, 'fix', 'now', 'a'.repeat(1001)))
  projects[1].ready = false
  const blocked = view.jointView(board, 12)
  assert.equal(blocked.analyze, true)
  assert.equal(blocked.fix, false)
  assert.match(blocked.block, /后端/)
  assert.throws(() => view.jointBody(blocked, 'fix', 'now'))
  assert.ok(view.rematchBlock(board, 12, false))
})

check('019 忙碌、失败、部分验证及已发布记录不能绕过联合发布门禁', () => {
  const { board, issue, tasks } = jointFixture({ runId: 'now', status: 'failed', phase: 'publish', passed: true })
  for (const task of tasks) task.pipeline = { status: 'verified', analysisId: 'a', fixCommit: 'c', jointRunId: 'now',
    projectConfig: { repoUrl: 'remote', projectId: task.projectId }, verification: { analysisId: 'a', fixCommit: 'c', verdict: 'verified' } }
  assert.equal(view.jointView(board, 12).publish, false)
  issue.joint.approved = tasks.map(({ projectId }) => ({ projectId, analysisId: 'a', commit: 'c', repo: 'remote' }))
  assert.deepEqual(view.jointBody(view.jointView(board, 12), 'publish', 'now'), { id: 12, action: 'publish', runId: 'now' })
  tasks[1].pipeline.fixCommit = 'new'
  assert.equal(view.jointView(board, 12).publish, false)
  issue.joint.phase = 'verify'
  for (const status of ['preparing', 'analyzing', 'fixing', 'verifying', 'publishing', 'published', 'failed', 'partial']) {
    issue.joint.status = status
    const model = view.jointView(board, 12)
    assert.equal(model.analyze, ['failed', 'partial'].includes(status))
    assert.equal(model.fix, false)
    assert.equal(model.publish, false)
  }
  tasks[1].pipeline.prUrl = 'published'
  assert.equal(view.jointView(board, 12).analyze, false)
})

check('011 项目筛选先于状态计数；清除项目保留来源与状态，旧记录归默认项目', () => {
  const issues = [
    { id: 1, platform: 'qq', status: 'done' },
    { id: 2, platform: 'qq', status: 'done', projectId: 'a' },
    { id: 3, platform: 'qq', status: 'open', projectId: 'a' },
    { id: 4, platform: 'wecom', status: 'done', projectId: 'a' },
  ]
  const result = filterBoard(issues, 'qq', 'done', 'a')
  assert.deepEqual(result.counts, { all: 2, open: 1, done: 1, doing: 0, review: 0 })
  assert.deepEqual(result.issues, [issues[1]])
  assert.deepEqual(filterBoard(issues, 'qq', 'done', 'default').issues, [issues[0]])
  assert.deepEqual(filterBoard(issues, 'qq', 'done', '').issues, [issues[1], issues[0]])
})

check('018 重新识别必须核对整条原始问题、宿主能力和操作状态', () => {
  const issue = { id: 12, projectId: null, status: 'open' }
  const board = { rematchSupported: true, issues: [issue] }
  assert.equal(view.rematchBlock(board, 12, false), '')
  assert.match(view.rematchBlock({ issues: [issue] }, 12, false), /重载/)
  assert.match(view.rematchBlock(board, 12, true), /操作/)
  assert.ok(view.rematchBlock(board, 11, false))
  const left = { projectId: 'ui', status: 'open' }, right = { projectId: 'api', status: 'open' }
  for (const progress of [{ status: 'doing' }, { status: 'done' }, { pipeline: { status: 'failed' } }]) {
    assert.ok(view.rematchBlock({ ...board, issues: [{ ...issue, ...progress }] }, 12, false))
    const multi = { ...issue, projectId: 'ui', tasks: [left, { ...right, ...progress }] }
    assert.ok(view.rematchBlock({ ...board, issues: [multi] }, 12, false))
  }
  assert.equal(view.rematchBlock({ ...board, issues: [{ ...issue, projectId: 'ui', tasks: [left, right] }] }, 12, false), '')
})

check('018 诊断不把缺失或异常分数当成零，保留低于门槛的真实分数', () => {
  for (const score of [undefined, null, -1, NaN, Infinity, '0.85', 1.1]) assert.equal(view.confidenceLabel(score), '')
  assert.equal(view.confidenceLabel(0), '0%')
  assert.equal(view.confidenceLabel(0.849), '84.9%')
  assert.equal(view.confidenceLabel(0.85), '85%')
})

check('017 操作载荷按具体项目定位，确认发布不影响普通提交与旧记录', () => {
  const target = { id: 11, projectId: 'backend' }
  assert.deepEqual(view.actionBody('analyze', target), target)
  assert.deepEqual(view.actionBody('fix', target, { analysisId: 'x', confirmAssumptions: true }), { ...target, analysisId: 'x', confirmAssumptions: true })
  assert.deepEqual(view.actionBody('publish', target), target)
  assert.deepEqual(view.actionBody('publish-confirm', target), { ...target, confirm: true })
  assert.deepEqual(view.actionBody('analyze', { id: 3 }), { id: 3 })
  assert.throws(() => view.actionBody('analyze', { id: 11, projectId: 'frontend', tasks: [target] }))
})

check('013 待分配独立于默认项目，按当前来源和状态统计，切换项目不重置其他条件', () => {
  const rows = [
    { id: 1, platform: 'qq', status: 'open' },
    { id: 2, platform: 'qq', status: 'open', projectId: null },
    { id: 3, platform: 'qq', status: 'done', projectId: null },
    { id: 4, platform: 'wecom', status: 'open', projectId: null },
    { id: 5, platform: 'qq', status: 'open', projectId: 'default' },
  ]
  const defaults = filterBoard(rows, 'qq', 'open', 'default')
  assert.deepEqual(defaults.issues.map(i => i.id), [5, 1])
  assert.equal(defaults.unassigned, 1)
  const pool = filterBoard(rows, 'qq', 'open', view.UNASSIGNED)
  assert.deepEqual(pool.issues.map(i => i.id), [2])
  assert.deepEqual(pool.counts, { all: 2, open: 1, doing: 0, review: 0, done: 1 })
  assert.equal(filterBoard(rows, '', 'all').unassigned, 3)
  assert.deepEqual(filterBoard(rows, 'qq', 'open').issues.map(i => i.id), [5, 2, 1])
})

check('013 待分配不可执行，手动分配仅列出活动项目，未配置修复也允许接收', () => {
  const projects = [{ id: 'default', name: '旧项目', ready: true }, { id: 'b', name: '新项目', key: 'NEW', ready: false },
    { id: 'c', name: '归档', archived: true, ready: true }]
  const ready = view.readyProjects({ projects })
  assert.equal(view.issueReady(ready, undefined), true)
  assert.equal(view.issueReady(ready, null), false)
  assert.deepEqual(panelActions(pipeline(), view.issueReady(ready, null)), ALL_FALSE)
  assert.deepEqual(view.assignmentOptions(projects), [{ value: 'default', label: '旧项目' }, { value: 'b', label: '新项目 · #NEW' }])
  assert.deepEqual(view.assignmentOptions(undefined), [])
})

check('012 手动分析与修复独立：仅分析的项目不出现修复、确认与发布动作', () => {
  const board = { projects: [{ id: 'a', analysisReady: true, ready: false }], autofix: { enabled: true } }
  assert.equal(view.readyProjects(board).size, 0)
  assert.equal(view.readyProjects(board, 'analysisReady').has('a'), true)
  assert.deepEqual(panelActions(undefined, false, true), { ...ALL_FALSE, analyze: true })
  assert.deepEqual(panelActions(pipeline({ status: 'analyzed' }), false, true), { ...ALL_FALSE, analyze: true })
  for (const status of ['analyzing', 'fixing', 'verifying', 'pr_ready']) {
    assert.deepEqual(panelActions(pipeline({ status }), false, true), ALL_FALSE)
  }
  assert.equal(panelActions(pipeline(), false, true).publish, false)
  assert.equal(view.readyProjects({ ...board, autofix: { enabled: false } }, 'analysisReady').size, 0)
})

check('012 旧 Host 无项目就绪信息时只允许默认项目沿用全局状态', () => {
  const autofix = { enabled: true, ready: true }
  assert.deepEqual([...view.readyProjects({ autofix })], ['default'])
  const projects = [{ id: 'default' }, { id: 'other' }]
  assert.deepEqual([...view.readyProjects({ autofix, projects })], ['default'])
  assert.equal(view.readyProjects({ projects }).size, 0)
})

check('012 以各项目 ready 独立控制所有流水线动作，归档、暂停或未知项目均不可执行', () => {
  const projects = [{ id: 'default', ready: false }, { id: 'other', ready: true }, { id: 'old', ready: true, archived: true }]
  for (const ready of [true, false]) {
    const allowed = view.readyProjects({ projects, autofix: { enabled: true, ready } })
    assert.deepEqual([...allowed], ['other'])
    assert.equal(panelActions(undefined, allowed.has('other')).analyze, true)
    assert.equal(panelActions(pipeline(), allowed.has('other')).publish, true)
    for (const id of ['default', 'old', 'missing']) assert.deepEqual(panelActions(pipeline(), allowed.has(id)), ALL_FALSE)
  }
  assert.equal(view.readyProjects({ projects, autofix: { enabled: false, ready: true } }).size, 0)
})

const since = new Date(2026, 11, 26, 13, 30, 20).getTime()
const emptyStats = {
  startedAt: since, received: 0, lastReceivedAt: 0, lastType: '', parsed: 0, parseFailed: 0,
  filtered: 0, lastFilter: '', lastFilterAt: 0, processed: 0, lastVerdict: '',
  replied: 0, replyFailed: 0, lastReplyAt: 0, lastError: '', lastErrorAt: 0, lastCode: '',
}

check('010 运行摘要按实例展示，不在问题面板重复显示', () => {
  const row = { ...emptyStats, platform: 'qq', botId: 'a', status: 'ready', received: 4, processed: 3, replied: 2, replyFailed: 1,
    lastError: '回复失败', lastCode: '42', lastErrorAt: since, lastReceivedAt: since, lastReplyAt: since + 1000 }
  const [card] = diagnosticCards([row])
  assert.deepEqual(card.metrics.map(m => m.value), [4, 3, 2, 1])
  assert.match(card.lastReceived, /13:30:20/)
  assert.match(card.lastReply, /13:30:21/)
  assert.match(card.error, /回复失败.*42/)
  for (const [platform, botName] of [['qq', 'QQ'], ['feishu', '飞书'], ['wecom', '企业微信']]) {
    assert.equal(view.sourceLabel({ platform, botName }), botName)
  }
  const panel = readFileSync(new URL('../src/client/IssuePanel.tsx', import.meta.url), 'utf8')
  assert.doesNotMatch(panel, /channelStatuses|diagnosticCards|机器人诊断/)
})

check('010 同平台逐台展示状态和诊断，不叠加旧渠道状态', () => {
  const rows = [
    { ...emptyStats, botId: 'a', botName: '客服', platform: 'qq', status: 'ready', received: 2 },
    { ...emptyStats, botId: 'b', botName: '研发', platform: 'qq', status: 'disconnected' },
    { ...emptyStats, botId: 'c', botName: '测试', platform: 'qq', status: 'disabled' },
  ]
  assert.deepEqual(channelStatuses({ channelDiagnostics: rows, wecomStatus: 'ready' }).map(s => s.label),
    ['QQ · 客服：已连接', 'QQ · 研发：已断开', 'QQ · 测试：已停用'])
  assert.deepEqual(channelStatuses({ channelDiagnostics: [], wecomStatus: 'ready' }), [])
  const cards = diagnosticCards(rows)
  assert.deepEqual(cards.map(c => c.title), ['QQ · 客服 · 已连接', 'QQ · 研发 · 已断开', 'QQ · 测试 · 已停用'])
  assert.match(cards[0].lines.join(' '), /收件 2/)
  assert.match(cards[1].lines.join(' '), /收件 0/)
})

check('010 问题来源显示历史机器人名，旧数据仍显示平台', () => {
  assert.equal(view.sourceLabel({ platform: 'wecom', botName: '原名称' }), '企业微信 · 原名称')
  assert.equal(view.sourceLabel({ platform: 'feishu' }), '飞书')
  assert.equal(view.sourceLabel({}), 'QQ')
})

check('009 三端诊断含停用渠道，零计数说明起点，旧 Host 无诊断不报错', () => {
  assert.deepEqual(diagnosticCards(undefined), [])
  const cards = diagnosticCards([
    { ...emptyStats, platform: 'qq', status: 'disabled' },
    { ...emptyStats, platform: 'wecom', status: 'unconfigured' },
    { ...emptyStats, platform: 'feishu', status: 'ready' },
  ])
  assert.deepEqual(cards.map(card => card.title), ['QQ · 已停用', '企业微信 · 待配置', '飞书 · 已连接'])
  for (const card of cards) {
    const text = card.lines.join(' ')
    assert.match(text, /统计起点.*13:30:20/)
    assert.match(text, /尚未收到消息回调/)
    assert.doesNotMatch(text, /1970|undefined|NaN|Invalid Date/)
  }
})

check('009 诊断分阶段展示过滤、处理和回复错误，保留数字码，不回显敏感标记', () => {
  const row = {
    ...emptyStats, platform: 'feishu', status: 'ready', received: 2, parsed: 2, lastType: 'text',
    lastReceivedAt: since + 1000, filtered: 1, lastFilter: '重复消息', lastFilterAt: since + 2000,
    processed: 1, lastVerdict: '已登记', replied: 0, replyFailed: 1,
    lastError: '回复失败', lastCode: '99991672', lastErrorAt: since + 3000, raw: 'SENSITIVE',
  }
  const text = diagnosticCards([row])[0].lines.join(' ')
  assert.match(text, /收件 2.*13:30:21.*text/)
  assert.match(text, /解析成功 2.*失败 0/)
  assert.match(text, /过滤 1.*重复消息.*13:30:22/)
  assert.match(text, /处理 1.*已登记/)
  assert.match(text, /回复成功 0.*失败 1/)
  assert.match(text, /回复失败.*99991672.*13:30:23/)
  assert.doesNotMatch(text, /SENSITIVE/)
  const [changed] = diagnosticCards([{ ...row, replied: 1, lastReplyAt: since + 4000, status: 'SENSITIVE',
    lastType: 'SENSITIVE', lastCode: 'SENSITIVE' }])
  assert.match(changed.lines.join(' '), /回复成功 1.*13:30:24/)
  assert.doesNotMatch(JSON.stringify(changed), /SENSITIVE/)
})

check('008 企微与飞书状态独立展示，停用不展示，未知状态不回显错误', () => {
  assert.deepEqual(channelStatuses(null), [])
  assert.deepEqual(channelStatuses({ wecomStatus: 'disabled', feishuStatus: 'disabled' }), [])
  assert.deepEqual(channelStatuses({ feishuStatus: 'ready' }), [{ label: '飞书：已连接', ready: true }])
  assert.deepEqual(channelStatuses({ wecomStatus: 'ready', feishuStatus: 'unconfigured' }), [
    { label: '企业微信：已连接', ready: true }, { label: '飞书：待配置', ready: false },
  ])
  assert.deepEqual(channelStatuses({ feishuStatus: 'unexpected raw error' }), [{ label: '飞书：状态未知', ready: false }])
})

check('007 仅启用的企微显示受控状态，不展示原始错误内容', () => {
  const wecomStatusLabel = wecomStatus => channelStatuses({ wecomStatus })[0]?.label.replace('企业微信：', '') ?? ''
  assert.equal(wecomStatusLabel(undefined), '')
  assert.equal(wecomStatusLabel('disabled'), '')
  assert.equal(wecomStatusLabel('unconfigured'), '待配置')
  assert.equal(wecomStatusLabel('connecting'), '连接中')
  assert.equal(wecomStatusLabel('ready'), '已连接')
  assert.equal(wecomStatusLabel('reconnecting'), '重连中')
  assert.equal(wecomStatusLabel('disconnected'), '已断开')
  assert.equal(wecomStatusLabel('error'), '连接异常')
  assert.equal(wecomStatusLabel('stopped'), '已停止')
  assert.equal(wecomStatusLabel('unexpected raw error'), '状态未知')
})

check('006 旧问题来源回退 QQ，其他来源及异常值不误标', () => {
  assert.equal(platformLabel(), 'QQ')
  assert.equal(platformLabel('qq'), 'QQ')
  assert.equal(platformLabel('wecom'), '企业微信')
  assert.equal(platformLabel('feishu'), '飞书')
  assert.equal(platformLabel('test-b'), 'test-b')
  assert.equal(platformLabel('  '), '未知来源')
  assert.equal(platformLabel(null), '未知来源')
})

check('010 来源固定三平台，零问题也可选，同平台实例合并统计', () => {
  assert.deepEqual(view.sourceOptions, [
    { value: 'qq', label: 'QQ' },
    { value: 'feishu', label: '飞书' },
    { value: 'wecom', label: '企业微信' },
  ])
  const all = [
    { id: 1, status: 'open' },
    { id: 2, status: 'done', platform: 'qq', botId: 'a', botName: '旧名' },
    { id: 3, status: 'open', platform: 'qq', botId: 'b', botName: '研发' },
    { id: 4, status: 'open', platform: 'qq', botId: 'a', botName: '客服' },
    { id: 5, status: 'open', platform: 'wecom', botId: 'd', botName: '内测' },
  ]
  const selected = filterBoard(all, 'qq', 'done')
  assert.deepEqual(selected.issues.map(i => i.id), [2])
  assert.equal(selected.counts.open, 3)
  assert.equal(filterBoard(all, 'feishu', 'all').counts.all, 0)
  assert.equal(filterBoard(all, '', 'all').counts.all, 5)
  assert.deepEqual(filterBoard(all, 'wecom', 'open').issues.map(i => i.id), [5])
})

check('006 来源与状态组合筛选，按来源统计并可恢复完整倒序列表', () => {
  const all = [
    { id: 1, status: 'done' },
    { id: 2, status: 'open', platform: 'qq' },
    { id: 3, status: 'done', platform: 'wecom' },
    { id: 4, status: 'open', platform: 'test-b' },
  ]
  const qq = filterBoard(all, 'qq', 'done')
  assert.deepEqual(qq.issues.map(i => i.id), [1])
  assert.deepEqual(qq.counts, { all: 2, done: 1, open: 1, doing: 0, review: 0 })
  assert.deepEqual(filterBoard(all, 'test-b', 'done').issues, [])
  assert.deepEqual(filterBoard(all, 'test-b', 'all').issues.map(i => i.id), [4])
  assert.deepEqual(filterBoard(all, '', 'done').issues.map(i => i.id), [3, 1])
  assert.deepEqual(filterBoard(all, '', 'all').issues.map(i => i.id), [4, 3, 2, 1])
  assert.deepEqual(all[0], { id: 1, status: 'done' })
})

const SPEC = {
  schemaVersion: 1,
  analysisId: 'analysis-1',
  repo: 'git@example.com:o/r.git',
  baseRef: 'v1',
  baseSha: 'base-1',
  createdAt: 1,
  desiredBehavior: '行为',
  acceptanceCriteria: [{ id: 'AC-1', text: '验收', verifyBy: 'automated' }],
  nonGoals: [],
  assumptions: [],
  openQuestions: [],
}
const PLAN = {
  schemaVersion: 1,
  analysisId: 'analysis-1',
  createdAt: 1,
  rootCause: '根因',
  codeEvidence: [{ file: 'src/a.ts', line: 1 }],
  changeScope: ['src/a.ts'],
  verificationPlan: [{ acId: 'AC-1', how: '测试' }],
  risks: [],
}
const VERIFIED = {
  schemaVersion: 1,
  analysisId: 'analysis-1',
  fixCommit: 'commit-1',
  sessionId: 'verify-1',
  verdict: 'verified',
  criteria: [{ id: 'AC-1', status: 'pass', evidence: 'ok' }],
  testRun: {
    configured: true,
    ran: true,
    command: 'pnpm test',
    status: 'passed',
    exitCode: 0,
    signal: null,
    timedOut: false,
    durationMs: 1,
    outputSummary: 'ok',
    outputTruncated: false,
    commit: 'commit-1',
  },
  startedAt: 1,
  finishedAt: 2,
}

const BRIEF = {
  schemaVersion: 2,
  analysisId: 'analysis-1',
  summary: '分析结果：根因在 value 初始为 1。',
  featurePaths: [{ path: 'specs/001-existing', action: 'modify' }],
  candidates: [],
  recordedAt: 1,
}
/** 旧 002 v1 记录（只读兼容，不迁移）。 */
const LEGACY_BRIEF = {
  schemaVersion: 1,
  analysisId: 'analysis-1',
  analysis: '旧分析结果',
  direction: '旧修复方向',
  featurePaths: [{ path: 'specs/001-existing', action: 'modify' }],
  candidates: [],
  recordedAt: 1,
}
const SDD = {
  schemaVersion: 1,
  analysisId: 'analysis-1',
  mode: 'auto',
  enabled: true,
  hasSpecify: true,
  baseSha: 'base-1',
  detectedAt: 1,
}
const SDD_CHANGES = {
  schemaVersion: 1,
  analysisId: 'analysis-1',
  fixCommit: 'commit-1',
  features: [
    {
      path: 'specs/001-existing',
      action: 'modify',
      files: ['specs/001-existing/spec.md', 'specs/001-existing/plan.md', 'specs/001-existing/tasks.md'],
      created: [],
    },
    {
      path: 'specs/003-new',
      action: 'create',
      files: ['specs/003-new/spec.md'],
      created: ['specs/003-new/spec.md'],
    },
  ],
  recordedAt: 1,
}

/** 基准 pipeline（verified 且证据当前）。 */
function pipeline(overrides = {}) {
  return {
    status: 'verified',
    analysisId: 'analysis-1',
    spec: SPEC,
    plan: PLAN,
    verification: VERIFIED,
    fixBranch: 'fix/issue-1',
    fixCommit: 'commit-1',
    worktree: '/tmp/worktree',
    brief: BRIEF,
    sdd: SDD,
    ...overrides,
  }
}

const ALL_FALSE = { analyze: false, fix: false, publish: false, confirmPartial: false }

check('021 分析纠偏中禁止操作，需要协作但未能补齐时仅允许重新分析', () => {
  const pending = { status: 'pending', reason: '等待复检' }
  const blocked = { status: 'blocked', reason: '前端项目未确定' }
  for (const status of ['analyzed', 'failed', 'verified', 'verify_partial']) {
    assert.deepEqual(panelActions(pipeline({ status, correction: pending }), true), ALL_FALSE)
    assert.deepEqual(panelActions(pipeline({ status, correction: pending }), false, true), ALL_FALSE)
    const p = pipeline({ status, correction: blocked })
    assert.deepEqual(panelActions(p, true), { ...ALL_FALSE, analyze: true })
    assert.deepEqual(panelActions(p, false, true), { ...ALL_FALSE, analyze: true })
    assert.deepEqual(panelActions(p, false), ALL_FALSE)
    assert.equal(reviewAction(p, 'fix'), null)
    assert.equal(reviewAction({ ...p, spec: { ...p.spec, openQuestions: ['确认？'] } }, 'confirm'), null)
  }
  assert.deepEqual(panelActions(pipeline({ status: 'analyzing', correction: blocked }), true), ALL_FALSE)
  assert.deepEqual(panelActions(pipeline({ publishedAt: 123, correction: blocked }), true), ALL_FALSE)
  const task = { id: 13, projectId: 'api', pipeline: pipeline({ correction: blocked }) }
  assert.deepEqual(view.actionBody('analyze', task), { id: 13, projectId: 'api' })
  for (const action of ['fix', 'publish', 'publish-confirm']) assert.throws(() => view.actionBody(action, task), /归属/)
  assert.throws(() => view.actionBody('analyze', { ...task, pipeline: pipeline({ correction: pending }) }), /归属/)
})

check('021 归属纠偏记录保留在同编号问题上，筛选后可继续联合分析而非按单仓修复', () => {
  const { issue, board } = jointFixture()
  issue.correction = { reason: '后端缺少表格界面', analysisId: 'old-analysis', sessionId: 'old-session' }
  const [visible] = filterBoard([issue], '', 'all', 'p1').issues
  assert.deepEqual(visible.correction, issue.correction)
  assert.deepEqual(view.jointView(board, visible.id).names, ['前端', '后端'])
  assert.equal(view.jointView(board, visible.id).analyze, true)
  assert.equal(view.jointView(board, visible.id).fix, false)
  assert.throws(() => view.actionBody('analyze', { ...issue, tasks: undefined, projectId: 'p1' }), /联合/)
  assert.throws(() => view.actionBody('fix', { ...issue, tasks: undefined, projectId: 'p0' }), /联合/)
  const ui = readFileSync(new URL('../src/client/IssuePanel.tsx', import.meta.url), 'utf8')
  assert.match(ui, /issue\.correction\.reason/)
  assert.match(ui, /pipeline\.correction\.reason/)
  assert.ok(ui.includes('核对归属中') && ui.includes('归属待核实'))
})

check('pipelineStatusLabel 覆盖旧状态与四个新状态，绝不返回 undefined', () => {
  const statuses = [
    'preparing', 'analyzing', 'analyzed', 'failed', 'fixing', 'fixed', 'fix_failed',
    'verifying', 'verified', 'verify_partial', 'verify_failed', 'pr_ready',
  ]
  for (const status of statuses) {
    const label = pipelineStatusLabel(status)
    assert.equal(typeof label, 'string')
    assert.ok(label.length > 0)
    assert.notEqual(label, 'undefined')
  }
  assert.equal(pipelineStatusLabel('verifying'), '验证中')
  assert.equal(pipelineStatusLabel('verified'), '已验证')
  assert.equal(pipelineStatusLabel('verify_partial'), '部分验证')
  assert.equal(pipelineStatusLabel('verify_failed'), '验证失败')
  assert.equal(pipelineStatusLabel('unknown-status'), 'unknown-status')
  assert.equal(typeof pipelineStatusLabel(undefined), 'string')
  assert.equal(typeof pipelineStatusLabel(null), 'string')
})

check('verificationVerdictLabel / criterionStatusLabel 映射完整', () => {
  assert.equal(verificationVerdictLabel('verified'), '已验证')
  assert.equal(verificationVerdictLabel('partial'), '部分验证')
  assert.equal(verificationVerdictLabel('failed'), '验证失败')
  for (const value of ['verified', 'partial', 'failed', 'weird']) {
    assert.notEqual(verificationVerdictLabel(value), 'undefined')
  }
  assert.equal(typeof verificationVerdictLabel(undefined), 'string')
  assert.equal(criterionStatusLabel('pass'), '通过')
  assert.equal(criterionStatusLabel('fail'), '失败')
  assert.equal(criterionStatusLabel('unverified'), '未验证')
  assert.equal(typeof criterionStatusLabel(undefined), 'string')
})

check('无 pipeline：autofixReady 决定分析按钮；未就绪全部禁用', () => {
  assert.deepEqual(panelActions(undefined, true), { analyze: true, fix: false, publish: false, confirmPartial: false })
  assert.deepEqual(panelActions(null, true), { analyze: true, fix: false, publish: false, confirmPartial: false })
  assert.deepEqual(panelActions(undefined, false), ALL_FALSE)
})

check('autofixReady=false 时任何状态都全部禁用', () => {
  for (const status of ['analyzed', 'fix_failed', 'verify_failed', 'verified', 'verify_partial', 'fixed', 'failed']) {
    assert.deepEqual(panelActions(pipeline({ status }), false), ALL_FALSE, `${status} 应全部禁用`)
  }
})

check('preparing / analyzing / fixing / verifying：四个动作全 false', () => {
  for (const status of ['preparing', 'analyzing', 'fixing', 'verifying']) {
    assert.deepEqual(panelActions(pipeline({ status }), true), ALL_FALSE, `${status} 应全部禁用`)
  }
})

check('analyzed：有当前 spec+plan 可分析+修复；旧记录只可重新分析', () => {
  assert.deepEqual(panelActions(pipeline({ status: 'analyzed' }), true), {
    analyze: true, fix: true, publish: false, confirmPartial: false,
  })
  assert.deepEqual(panelActions(pipeline({ status: 'analyzed', spec: undefined, plan: undefined }), true), {
    analyze: true, fix: false, publish: false, confirmPartial: false,
  })
  assert.deepEqual(panelActions(pipeline({
    status: 'analyzed',
    spec: { ...SPEC, acceptanceCriteria: [] },
  }), true).fix, false, '没有 AC 不可修复')
  assert.deepEqual(panelActions(pipeline({
    status: 'analyzed',
    spec: { ...SPEC, analysisId: 'stale' },
  }), true).fix, false, '旧代次 spec 不可修复')
  assert.deepEqual(panelActions(pipeline({
    status: 'analyzed',
    plan: { ...PLAN, analysisId: 'stale' },
  }), true).fix, false, '旧代次 plan 不可修复')
})

check('fix_failed：有 spec/plan 可重分析+重修复；旧记录只可重分析', () => {
  assert.deepEqual(panelActions(pipeline({ status: 'fix_failed' }), true), {
    analyze: true, fix: true, publish: false, confirmPartial: false,
  })
  assert.deepEqual(panelActions(pipeline({ status: 'fix_failed', spec: undefined, plan: undefined }), true), {
    analyze: true, fix: false, publish: false, confirmPartial: false,
  })
})

check('verify_failed：可重新分析/重新修复，不可发布', () => {
  assert.deepEqual(panelActions(pipeline({ status: 'verify_failed' }), true), {
    analyze: true, fix: true, publish: false, confirmPartial: false,
  })
  assert.deepEqual(panelActions(pipeline({ status: 'verify_failed', spec: undefined, plan: undefined }), true), {
    analyze: true, fix: false, publish: false, confirmPartial: false,
  })
})

check('012 本地源不显示发布或人工发布按钮，允许重新分析', () => {
  for (const status of ['verified', 'verify_partial']) {
    const p = pipeline({ status, projectConfig: { localPath: 'local', repoUrl: '' },
      verification: { ...VERIFIED, verdict: status === 'verified' ? 'verified' : 'partial' } })
    assert.deepEqual(panelActions(p, true), { analyze: true, fix: false, publish: false, confirmPartial: false })
  }
})

check('verified（verification 当前）：只显示发布；过期/缺失不显示发布', () => {
  assert.deepEqual(panelActions(pipeline(), true), {
    analyze: false, fix: false, publish: true, confirmPartial: false,
  })
  const stale = panelActions(pipeline({
    verification: { ...VERIFIED, analysisId: 'old-analysis' },
  }), true)
  assert.equal(stale.publish, false)
  assert.equal(stale.confirmPartial, false)
  const staleCommit = panelActions(pipeline({
    verification: { ...VERIFIED, fixCommit: 'old-commit' },
  }), true)
  assert.equal(staleCommit.publish, false)
  const missing = panelActions(pipeline({ verification: undefined }), true)
  assert.equal(missing.publish, false)
  const noBranch = panelActions(pipeline({ fixBranch: undefined }), true)
  assert.equal(noBranch.publish, false)
  const noCommit = panelActions(pipeline({ fixCommit: undefined }), true)
  assert.equal(noCommit.publish, false)
})

check('verify_partial（verification 当前）：publish 与 confirmPartial 可用，无 analyze/fix', () => {
  const partialVerification = { ...VERIFIED, verdict: 'partial' }
  const actions = panelActions(pipeline({ status: 'verify_partial', verification: partialVerification }), true)
  assert.deepEqual(actions, { analyze: false, fix: false, publish: true, confirmPartial: true })
  const stale = panelActions(pipeline({
    status: 'verify_partial',
    verification: { ...partialVerification, fixCommit: 'old' },
  }), true)
  assert.equal(stale.publish, false)
  assert.equal(stale.confirmPartial, false)
  const missing = panelActions(pipeline({ status: 'verify_partial', verification: undefined }), true)
  assert.equal(missing.confirmPartial, false)
})

check('旧 fixed：不可发布；有 spec/plan 且无当前验证可重新修复，否则只可分析', () => {
  assert.deepEqual(panelActions(pipeline({ status: 'fixed', verification: undefined }), true), {
    analyze: true, fix: true, publish: false, confirmPartial: false,
  })
  assert.deepEqual(panelActions(pipeline({
    status: 'fixed', verification: undefined, spec: undefined, plan: undefined,
  }), true), {
    analyze: true, fix: false, publish: false, confirmPartial: false,
  })
  const withCurrentVerification = panelActions(pipeline({ status: 'fixed' }), true)
  assert.equal(withCurrentVerification.publish, false, '旧 fixed 即使带 verification 也不可发布（评审决议 3）')
  assert.equal(withCurrentVerification.confirmPartial, false)
  assert.equal(withCurrentVerification.fix, false)
})

check('pr_ready：只展示既有链接，四个动作全 false', () => {
  assert.deepEqual(panelActions(pipeline({
    status: 'pr_ready', prUrl: 'https://github.com/o/r/pull/1', prNumber: 1,
  }), true), ALL_FALSE)
})

check('failed：只允许重新分析', () => {
  assert.deepEqual(panelActions(pipeline({ status: 'failed' }), true), {
    analyze: true, fix: false, publish: false, confirmPartial: false,
  })
})

check('已发布标志（prUrl / prNumber / publishedAt）阻止重新分析', () => {
  for (const flag of [{ prUrl: 'https://x' }, { prNumber: 3 }, { publishedAt: 123 }]) {
    const actions = panelActions(pipeline({ status: 'analyzed', ...flag }), true)
    assert.equal(actions.analyze, false, `${JSON.stringify(flag)} 不应允许重新分析`)
  }
})

check('缺少新字段的旧 pipeline 调用 panelActions 不抛错', () => {
  const legacy = { status: 'analyzed', summary: '旧摘要', worktree: '/x', files: ['a'], steps: ['b'] }
  assert.doesNotThrow(() => panelActions(legacy, true))
  assert.equal(panelActions(legacy, true).fix, false)
})

check('briefIsCurrent：合法 v2 summary 或旧 002 v1 通过；缺字段/代次/形状不合法返回 false', () => {
  const current = pipeline({ status: 'analyzed' })
  assert.equal(briefIsCurrent(current), true)
  assert.equal(briefIsCurrent({ ...current, brief: LEGACY_BRIEF }), true, '旧 002 analysis+direction 仍可修复')
  assert.equal(briefIsCurrent(undefined), false)
  assert.equal(briefIsCurrent(null), false)
  assert.equal(briefIsCurrent({ status: 'analyzed' }), false)
  assert.equal(briefIsCurrent({ ...current, brief: undefined }), false)
  assert.equal(briefIsCurrent({ ...current, sdd: undefined }), false)
  assert.equal(briefIsCurrent({ ...current, brief: { ...BRIEF, analysisId: 'old' } }), false)
  assert.equal(briefIsCurrent({ ...current, sdd: { ...SDD, analysisId: 'old' } }), false)
  assert.equal(briefIsCurrent({ ...current, brief: { ...BRIEF, summary: '   ' } }), false)
  assert.equal(briefIsCurrent({ ...current, brief: { ...BRIEF, summary: '' } }), false)
  assert.equal(briefIsCurrent({ ...current, brief: { ...BRIEF, summary: 'x'.repeat(301) } }), false, '新 summary 超 300 code point 不 current')
  assert.equal(briefIsCurrent({ ...current, brief: { ...BRIEF, summary: '😀'.repeat(300) } }), true, '300 个 emoji 按 code point 合法')
  assert.equal(briefIsCurrent({ ...current, brief: { ...BRIEF, summary: '😀'.repeat(301) } }), false)
  assert.equal(briefIsCurrent({ ...current, brief: { ...BRIEF, summary: 'x'.repeat(301), ...LEGACY_BRIEF } }), false, 'summary 超长不回退旧字段')
  assert.equal(briefIsCurrent({ ...current, brief: { ...LEGACY_BRIEF, direction: '' } }), false)
  assert.equal(briefIsCurrent({ ...current, brief: { ...LEGACY_BRIEF, analysis: '   ' } }), false)
  assert.equal(briefIsCurrent({ ...current, brief: { ...LEGACY_BRIEF, analysis: undefined } }), false)
  assert.equal(briefIsCurrent({ ...current, brief: { ...LEGACY_BRIEF, direction: undefined } }), false)
  assert.equal(briefIsCurrent({
    ...current,
    brief: { ...LEGACY_BRIEF, analysis: '旧分析'.repeat(400), direction: '旧方向'.repeat(400) },
  }), true, '旧 002 文本不新增长度上限（仍可修复/展示由显示层裁剪）')
  assert.equal(briefIsCurrent({ ...current, brief: { ...BRIEF, featurePaths: [{ path: 'specs/01-x', action: 'modify' }] } }), false)
  assert.equal(briefIsCurrent({ ...current, brief: { ...BRIEF, featurePaths: [{ path: 'specs/001-x', action: 'delete' }] } }), false)
  assert.equal(briefIsCurrent({ ...current, brief: { ...BRIEF, featurePaths: [] } }), false, 'SDD 启用时不能为空')
  assert.equal(briefIsCurrent({
    ...current,
    sdd: { ...SDD, enabled: false },
    brief: { ...BRIEF, featurePaths: [] },
  }), true, 'SDD 关闭且 featurePaths 为空合法')
  assert.equal(briefIsCurrent({
    ...current,
    sdd: { ...SDD, enabled: false },
  }), false, 'SDD 关闭时 featurePaths 必须为空')
  assert.equal(briefIsCurrent({ ...current, brief: { ...BRIEF, featurePaths: undefined } }), false)
  assert.equal(briefIsCurrent({ ...current, brief: { ...BRIEF, featurePaths: [BRIEF.featurePaths[0], BRIEF.featurePaths[0]] } }), false)
})

check('panelActions：无 brief 的旧 analyzed/fix_failed/verify_failed/fixed 不提供修复但可重新分析', () => {
  for (const status of ['analyzed', 'fix_failed', 'verify_failed']) {
    const actions = panelActions(pipeline({ status, brief: undefined, sdd: undefined }), true)
    assert.equal(actions.fix, false, `${status} 旧记录不应显示修复`)
    assert.equal(actions.analyze, true, `${status} 仍可重新分析`)
  }
  const legacyFixed = panelActions(pipeline({ status: 'fixed', verification: undefined, brief: undefined, sdd: undefined }), true)
  assert.equal(legacyFixed.fix, false)
  assert.equal(legacyFixed.analyze, true)
  // verify_partial 的确认发布不因无 brief 被改动。
  const partial = panelActions(pipeline({
    status: 'verify_partial',
    verification: { ...VERIFIED, verdict: 'partial' },
    brief: undefined,
    sdd: undefined,
  }), true)
  assert.equal(partial.confirmPartial, true)
  assert.equal(partial.publish, true)
  // autofixReady=false 仍全部 false（即使 brief 合法）。
  assert.deepEqual(panelActions(pipeline({ status: 'analyzed' }), false), ALL_FALSE)
})

check('briefFeatures：只返回 features/candidates，动作标签与候选仅展示、空/非法数据安全', () => {
  const display = briefFeatures(pipeline({
    brief: {
      ...BRIEF,
      featurePaths: [
        { path: 'specs/001-existing', action: 'modify' },
        { path: 'specs/003-new', action: 'create' },
      ],
      candidates: ['specs/004-maybe'],
    },
  }))
  assert.deepEqual(Object.keys(display).sort(), ['candidates', 'features'])
  assert.equal(display.analysis, undefined)
  assert.equal(display.direction, undefined)
  assert.equal(display.summary, undefined)
  assert.deepEqual(display.features.map((item) => item.label), ['修改', '新建'])
  assert.deepEqual(display.features.map((item) => item.path), ['specs/001-existing', 'specs/003-new'])
  assert.deepEqual(display.candidates, ['specs/004-maybe'])
  assert.equal(display.features.some((item) => item.path === 'specs/004-maybe'), false, '候选不能进入写入目标')
  const legacy = briefFeatures(pipeline({ brief: LEGACY_BRIEF }))
  assert.deepEqual(legacy.candidates, [])
  assert.equal('analysis' in legacy, false)
  assert.equal('direction' in legacy, false)
  assert.deepEqual(briefFeatures(undefined), { features: [], candidates: [] })
  assert.deepEqual(briefFeatures({ status: 'analyzed' }), { features: [], candidates: [] })
  assert.doesNotThrow(() => briefFeatures({ brief: { analysis: 1, featurePaths: 'x' } }))
})

check('sddChangesForDisplay：仅当前 analysisId+fixCommit 的 features 展示，stale/旧记录为空', () => {
  const changes = {
    schemaVersion: 1,
    analysisId: 'analysis-1',
    fixCommit: 'commit-1',
    features: [
      { path: 'specs/001-existing', action: 'modify', files: ['specs/001-existing/spec.md', 'specs/001-existing/plan.md', 'specs/001-existing/tasks.md'], created: [] },
      { path: 'specs/003-new', action: 'create', files: ['specs/003-new/spec.md'], created: ['specs/003-new/spec.md'] },
    ],
    recordedAt: 1,
  }
  const display = sddChangesForDisplay(pipeline({ sddChanges: changes }))
  assert.deepEqual(display.map((item) => item.label), ['修改', '新建'])
  assert.deepEqual(display[0].files, changes.features[0].files)
  assert.deepEqual(display[1].created, changes.features[1].created)
  assert.deepEqual(sddChangesForDisplay(pipeline({ sddChanges: { ...changes, analysisId: 'old' } })), [])
  assert.deepEqual(sddChangesForDisplay(pipeline({ sddChanges: { ...changes, fixCommit: 'old' } })), [])
  assert.deepEqual(sddChangesForDisplay(pipeline({ sddChanges: { ...changes, features: [] } })), [])
  assert.deepEqual(sddChangesForDisplay(pipeline({ sddChanges: undefined })), [])
  assert.deepEqual(sddChangesForDisplay(undefined), [])
  assert.doesNotThrow(() => sddChangesForDisplay({ status: 'verified', analysisId: 'analysis-1', fixCommit: 'commit-1' }))
})

check('briefSummary：新 summary trim/300/301/emoji/优先级、旧 002 拼接与截断、无简述空、stale 空；不改入参', () => {
  const base = { status: 'analyzed', analysisId: 'analysis-1' }
  assert.deepEqual(briefSummary(undefined), { summary: '', truncated: false, legacy: false })
  assert.deepEqual(briefSummary(null), { summary: '', truncated: false, legacy: false })
  assert.deepEqual(briefSummary({ status: 'analyzed' }), { summary: '', truncated: false, legacy: false })
  // 旧 001：无 brief 时用旧 pipeline.summary 兼容派生（legacy 简述）。
  assert.deepEqual(briefSummary({ status: 'analyzed', summary: '旧摘要', files: ['a'], steps: ['b'], spec: SPEC, plan: PLAN }), {
    summary: '旧摘要', truncated: false, legacy: true,
  })
  // 新 summary trim 后展示，不需要 SDD 上下文也能显示。
  const modern = briefSummary({ ...base, brief: { ...BRIEF, summary: '  新简述  ' } })
  assert.deepEqual(modern, { summary: '新简述', truncated: false, legacy: false })
  assert.deepEqual(Object.keys(modern).sort(), ['legacy', 'summary', 'truncated'])
  // 300 原样；301 取前 299 + '…'（含省略号总 code point = 300）。
  const ascii300 = 'a'.repeat(300)
  assert.deepEqual(briefSummary({ ...base, brief: { ...BRIEF, summary: `  ${ascii300}  ` } }), {
    summary: ascii300, truncated: false, legacy: false,
  })
  const asciiCut = briefSummary({ ...base, brief: { ...BRIEF, summary: 'a'.repeat(301) } })
  assert.equal(asciiCut.summary, `${'a'.repeat(299)}…`)
  assert.equal(Array.from(asciiCut.summary).length, 300)
  assert.equal(asciiCut.truncated, true)
  assert.equal(asciiCut.legacy, false)
  assert.equal(briefSummary({ ...base, brief: { ...BRIEF, summary: '😀'.repeat(300) } }).truncated, false)
  const emojiCut = briefSummary({ ...base, brief: { ...BRIEF, summary: '😀'.repeat(301) } })
  assert.equal(emojiCut.summary, `${'😀'.repeat(299)}…`, '按 code point 而非 UTF-16 裁到 299 + …')
  assert.equal(Array.from(emojiCut.summary).length, 300)
  assert.equal(emojiCut.truncated, true)
  // summary 优先于旧字段；summary 为空白时回退旧字段。
  assert.deepEqual(briefSummary({ ...base, brief: { ...LEGACY_BRIEF, summary: '新优先' } }), {
    summary: '新优先', truncated: false, legacy: false,
  })
  const longSummaryWithLegacy = briefSummary({ ...base, brief: { ...LEGACY_BRIEF, summary: 'x'.repeat(301) } })
  assert.equal(longSummaryWithLegacy.legacy, false, '非空 summary 超长时不回退旧字段')
  assert.equal(longSummaryWithLegacy.truncated, true)
  assert.deepEqual(briefSummary({ ...base, brief: { ...LEGACY_BRIEF, summary: '   ' } }), {
    summary: '旧分析结果；旧修复方向', truncated: false, legacy: true,
  })
  // 旧 002：analysis 与 direction trim 后用中文分号拼接，legacy=true。
  assert.deepEqual(briefSummary({ ...base, brief: { ...LEGACY_BRIEF, analysis: '  原因 A ', direction: ' 方向 B  ' } }), {
    summary: '原因 A；方向 B', truncated: false, legacy: true,
  })
  assert.deepEqual(briefSummary({ ...base, brief: { ...LEGACY_BRIEF, direction: '   ' } }), {
    summary: '旧分析结果', truncated: false, legacy: true,
  })
  // 旧拼接近/超过 300：不超过原样；超过按 299 + '…'。
  const legacyLong = briefSummary({
    ...base,
    brief: { ...LEGACY_BRIEF, analysis: 'a'.repeat(200), direction: 'b'.repeat(200) },
  })
  assert.equal(legacyLong.legacy, true)
  assert.equal(legacyLong.truncated, true)
  assert.equal(Array.from(legacyLong.summary).length, 300)
  assert.equal(legacyLong.summary, `${'a'.repeat(200)}；${'b'.repeat(98)}…`)
  assert.deepEqual(briefSummary({ ...base, brief: { ...LEGACY_BRIEF, analysis: 'a'.repeat(150), direction: 'b'.repeat(149) } }), {
    summary: `${'a'.repeat(150)}；${'b'.repeat(149)}`, truncated: false, legacy: true,
  })
  // stale analysisId 防御：不显示旧代次的简述。
  assert.deepEqual(briefSummary({ ...base, brief: { ...BRIEF, analysisId: 'old' } }), {
    summary: '', truncated: false, legacy: false,
  })
  assert.deepEqual(briefSummary({ ...base, brief: { ...LEGACY_BRIEF, analysisId: 'old' } }), {
    summary: '', truncated: false, legacy: false,
  })
  // stale brief 即使带旧的 pipeline.summary 也不回退，避免显示旧代次内容。
  assert.deepEqual(briefSummary({ ...base, summary: '旧 pipeline 摘要', brief: { ...BRIEF, analysisId: 'old' } }), {
    summary: '', truncated: false, legacy: false,
  })
  // 不修改入参。
  const source = { ...base, brief: { ...LEGACY_BRIEF, analysis: ' 原因 ', direction: ' 方向 ' } }
  const before = JSON.stringify(source)
  briefSummary(source)
  assert.equal(JSON.stringify(source), before)
})

check('briefSummary：旧 001 无 brief 回退 pipeline.summary——trim/300/301/emoji、无 summary 不伪造、brief 存在时不回退', () => {
  const oldPipeline = (summary) => ({
    status: 'pr_ready',
    summary,
    files: ['src/app.ts:1'],
    steps: ['node --test'],
    spec: SPEC,
    plan: PLAN,
    fixSummary: '修'.repeat(808),
    fixReport: { implementations: [] },
    verification: VERIFIED,
  })
  // #7 形状：253 字旧 summary + 808 字 fixSummary + spec/plan/fixReport/verification，无 brief/sdd。
  const summary253 = '根'.repeat(253)
  assert.deepEqual(briefSummary(oldPipeline(summary253)), {
    summary: summary253, truncated: false, legacy: true,
  })
  assert.equal(Array.from(briefSummary(oldPipeline(summary253)).summary).length, 253)
  assert.equal('brief' in oldPipeline(summary253), false)
  // trim
  assert.deepEqual(briefSummary(oldPipeline('  旧结论  ')), { summary: '旧结论', truncated: false, legacy: true })
  // 300 边界不截断；301 取前 299 + '…'。
  const ascii300 = 'a'.repeat(300)
  assert.deepEqual(briefSummary(oldPipeline(` ${ascii300} `)), { summary: ascii300, truncated: false, legacy: true })
  const ascii301 = briefSummary(oldPipeline('a'.repeat(301)))
  assert.equal(ascii301.summary, `${'a'.repeat(299)}…`)
  assert.equal(Array.from(ascii301.summary).length, 300)
  assert.equal(ascii301.truncated, true)
  assert.equal(ascii301.legacy, true)
  // emoji：300 不截断；301 按 code point 裁 299 + '…'（不是 UTF-16 长度）。
  assert.deepEqual(briefSummary(oldPipeline('😀'.repeat(300))), {
    summary: '😀'.repeat(300), truncated: false, legacy: true,
  })
  const emojiCut = briefSummary(oldPipeline('😀'.repeat(301)))
  assert.equal(emojiCut.summary, `${'😀'.repeat(299)}…`)
  assert.equal(Array.from(emojiCut.summary).length, 300)
  assert.equal(emojiCut.truncated, true)
  assert.equal(emojiCut.legacy, true)
  // 只有空白/缺失 summary：不伪造简述，旧 spec/plan 仍原样留在入参中（不改写）。
  assert.deepEqual(briefSummary(oldPipeline(undefined)), { summary: '', truncated: false, legacy: false })
  assert.deepEqual(briefSummary(oldPipeline('   \n\t ')), { summary: '', truncated: false, legacy: false })
  assert.deepEqual(briefSummary({ status: 'analyzed', spec: SPEC, plan: PLAN, files: ['a'], steps: ['b'] }), {
    summary: '', truncated: false, legacy: false,
  })
  // 有 brief 对象时（即使无可用文字）不回退 pipeline.summary；stale 也不回退。
  assert.deepEqual(briefSummary({
    status: 'analyzed', summary: '旧 pipeline 摘要', brief: { ...BRIEF, summary: '   ', analysis: '', direction: '' },
  }), { summary: '', truncated: false, legacy: false })
  assert.deepEqual(briefSummary({
    status: 'analyzed', analysisId: 'analysis-1', summary: '旧 pipeline 摘要', brief: { ...BRIEF, analysisId: 'old' },
  }), { summary: '', truncated: false, legacy: false })
  // brief 为 null 视为没有 brief 对象，回退旧 summary。
  assert.deepEqual(briefSummary({ status: 'analyzed', summary: '旧结论', brief: null }), {
    summary: '旧结论', truncated: false, legacy: true,
  })
  // 不修改旧 001 入参。
  const source = oldPipeline('  旧 summary  ')
  const before = JSON.stringify(source)
  briefSummary(source)
  assert.equal(JSON.stringify(source), before)
  assert.equal(Object.hasOwn(source, 'brief'), false)
})

check('specChangesForDisplay：无数据/仅 planned/仅 actual/both/候选/SDD 关闭/stale/旧 001 矩阵与 count 去重', () => {
  const emptyShape = { stage: 'none', planned: [], actual: [], candidates: [], hasChanges: false, changeCount: 0 }
  const noData = specChangesForDisplay(pipeline({
    status: 'analyzed',
    brief: { ...BRIEF, featurePaths: [], candidates: [] },
    sddChanges: undefined,
  }))
  assert.deepEqual(noData, emptyShape)
  assert.deepEqual(specChangesForDisplay(undefined), emptyShape)
  assert.deepEqual(specChangesForDisplay(null), emptyShape)
  assert.deepEqual(specChangesForDisplay({ status: 'analyzed' }), emptyShape, '旧 001 无 brief/sdd 安全为空')

  // 仅 planned（分析完成未修复）。
  const plannedOnly = specChangesForDisplay(pipeline({ status: 'analyzed', sddChanges: undefined }))
  assert.equal(plannedOnly.stage, 'planned')
  assert.equal(plannedOnly.hasChanges, true)
  assert.equal(plannedOnly.changeCount, 1)
  assert.deepEqual(plannedOnly.planned, [{ path: 'specs/001-existing', action: 'modify', label: '修改' }])
  assert.deepEqual(plannedOnly.actual, [])
  assert.deepEqual(plannedOnly.candidates, [])

  // 仅 actual（无 current planned）。
  const actualOnly = specChangesForDisplay(pipeline({
    status: 'verified',
    brief: { ...BRIEF, featurePaths: [] },
    sddChanges: SDD_CHANGES,
  }))
  assert.equal(actualOnly.stage, 'actual')
  assert.equal(actualOnly.hasChanges, true)
  assert.equal(actualOnly.changeCount, 2)
  assert.deepEqual(actualOnly.planned, [])
  assert.deepEqual(actualOnly.actual.map((item) => item.path), ['specs/001-existing', 'specs/003-new'])
  assert.deepEqual(actualOnly.actual[0].files, SDD_CHANGES.features[0].files)
  assert.deepEqual(actualOnly.actual[1].created, ['specs/003-new/spec.md'])

  // planned + actual：两节独立、同 path 不合并，count 按 path 去重。
  const both = specChangesForDisplay(pipeline({ sddChanges: SDD_CHANGES }))
  assert.equal(both.stage, 'both')
  assert.equal(both.hasChanges, true)
  assert.equal(both.changeCount, 2)
  assert.deepEqual(both.planned.map((item) => item.path), ['specs/001-existing'])
  assert.deepEqual(both.actual.map((item) => item.path), ['specs/001-existing', 'specs/003-new'])
  assert.equal(both.planned[0].label, '修改')
  assert.equal(both.actual[0].action, 'modify')
  assert.equal(both.actual[1].action, 'create')

  // 有 planned 时候选显示，但不进 planned/actual、不计 count。
  const withCandidates = specChangesForDisplay(pipeline({
    status: 'analyzed',
    brief: { ...BRIEF, candidates: ['specs/004-maybe'] },
    sddChanges: undefined,
  }))
  assert.deepEqual(withCandidates.candidates, ['specs/004-maybe'])
  assert.equal(withCandidates.stage, 'planned')
  assert.equal(withCandidates.hasChanges, true)
  assert.equal(withCandidates.changeCount, 1)
  assert.equal(withCandidates.planned.some((item) => item.path === 'specs/004-maybe'), false)
  assert.equal(withCandidates.actual.some((item) => item.path === 'specs/004-maybe'), false)

  // 只有 candidates：不计入口、stage none；非 current brief 的候选不进入视图。
  const candidatesOnly = specChangesForDisplay(pipeline({
    status: 'analyzed',
    brief: { ...BRIEF, featurePaths: [], candidates: ['specs/004-maybe'] },
    sddChanges: undefined,
  }))
  assert.equal(candidatesOnly.stage, 'none')
  assert.equal(candidatesOnly.hasChanges, false)
  assert.equal(candidatesOnly.changeCount, 0)
  assert.deepEqual(candidatesOnly.planned, [])
  assert.deepEqual(candidatesOnly.actual, [])
  assert.deepEqual(candidatesOnly.candidates, [])

  // SDD 关闭：即使遗留 brief 路径/候选/sddChanges 也全部为空。
  const disabled = specChangesForDisplay(pipeline({
    sdd: { ...SDD, enabled: false },
    brief: { ...BRIEF, candidates: ['specs/004-maybe'] },
    sddChanges: SDD_CHANGES,
  }))
  assert.deepEqual(disabled, emptyShape)

  // stale brief：planned/candidates 为空，当前 actual 仍展示。
  const staleBrief = specChangesForDisplay(pipeline({
    brief: { ...BRIEF, analysisId: 'old', candidates: ['specs/004-maybe'] },
    sddChanges: SDD_CHANGES,
  }))
  assert.equal(staleBrief.stage, 'actual')
  assert.deepEqual(staleBrief.planned, [])
  assert.deepEqual(staleBrief.candidates, [])
  assert.equal(staleBrief.changeCount, 2)

  // stale sddChanges：actual 为空，planned 保留。
  const staleActual = specChangesForDisplay(pipeline({ sddChanges: { ...SDD_CHANGES, fixCommit: 'old' } }))
  assert.equal(staleActual.stage, 'planned')
  assert.deepEqual(staleActual.actual, [])
  assert.equal(staleActual.changeCount, 1)
  const staleAnalysis = specChangesForDisplay(pipeline({ sddChanges: { ...SDD_CHANGES, analysisId: 'old' } }))
  assert.equal(staleAnalysis.stage, 'planned')
  assert.deepEqual(staleAnalysis.actual, [])

  // 旧 002 v1 brief 仍可用于 planned（兼容读取）。
  const legacy = specChangesForDisplay(pipeline({ status: 'analyzed', brief: LEGACY_BRIEF, sddChanges: undefined }))
  assert.equal(legacy.stage, 'planned')
  assert.deepEqual(legacy.planned.map((item) => item.path), ['specs/001-existing'])

  // 不修改入参。
  const source = pipeline({ sddChanges: SDD_CHANGES })
  const before = JSON.stringify(source)
  specChangesForDisplay(source)
  assert.equal(JSON.stringify(source), before)
})

function sourceSlice(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker)
  assert.notEqual(start, -1, `源码缺少起始标记：${startMarker}`)
  const end = source.indexOf(endMarker, start + startMarker.length)
  assert.notEqual(end, -1, `源码缺少结束标记：${endMarker}`)
  return source.slice(start, end)
}

const ISSUE_PANEL_SOURCE = readFileSync(new URL('../src/client/IssuePanel.tsx', import.meta.url), 'utf8')
const SPEC_CHANGES_SOURCE = readFileSync(new URL('../src/client/SpecChanges.tsx', import.meta.url), 'utf8')

check('UI 源码契约（IssuePanel）：旧 001 也统一紧凑折叠；详情/修复验证独立折叠与 aria；sddViolations/error 始终可见', () => {
  const panel = ISSUE_PANEL_SOURCE
  const briefBlock = sourceSlice(panel, 'function BriefBlock(', '/** 流水线结论')
  assert.ok(briefBlock.includes('briefSummary(pipeline)'), 'BriefBlock 必须使用 briefSummary')
  assert.ok(briefBlock.includes('简述'))
  assert.ok(briefBlock.includes("whiteSpace: 'pre-wrap'"))
  assert.equal(briefBlock.includes('briefFeatures('), false, 'BriefBlock 不得调用 briefFeatures')
  assert.equal(briefBlock.includes('featurePaths'), false, '简述区不得渲染 featurePaths')
  assert.equal(briefBlock.includes('candidates'), false, '简述区不得渲染 candidates')
  assert.equal(briefBlock.includes('SpecBlock'), false)
  assert.equal(briefBlock.includes('PlanBlock'), false)
  assert.equal(briefBlock.includes('pipeline.summary'), false)
  assert.equal(briefBlock.includes('pipeline.files'), false)
  assert.equal(briefBlock.includes('pipeline.steps'), false)

  assert.ok(panel.includes('const [detailsOpen, setDetailsOpen] = useState(false)'), '详情默认收起')
  assert.ok(panel.includes('const [specOpen, setSpecOpen] = useState(false)'), '抽屉默认关闭')
  assert.ok(panel.includes('const [fixOpen, setFixOpen] = useState(false)'), '修复与验证详情默认收起')
  assert.ok(panel.includes('const detailsRegionId = useId()'))
  assert.ok(panel.includes('const fixRegionId = useId()'))
  assert.ok(panel.includes('aria-expanded={detailsOpen}'))
  assert.ok(panel.includes('aria-controls={detailsRegionId}'))
  assert.ok(panel.includes('aria-expanded={fixOpen}'))
  assert.ok(panel.includes('aria-controls={fixRegionId}'))
  assert.ok(panel.includes('id={detailsRegionId}'))
  assert.ok(panel.includes('id={fixRegionId}'))
  const persistentRegion = panel.indexOf('<div id={detailsRegionId} hidden={!detailsOpen}>')
  assert.notEqual(persistentRegion, -1, '折叠时 aria-controls 引用的区域仍必须存在（hidden 隐藏）')
  const persistentFixRegion = panel.indexOf('<div id={fixRegionId} hidden={!fixOpen}>')
  assert.notEqual(persistentFixRegion, -1, '折叠时修复验证 aria-controls 引用的区域仍必须存在（hidden 隐藏）')
  assert.ok(panel.includes("'收起分析详情' : '展开分析详情'"))
  assert.ok(panel.includes("'收起修复与验证详情' : '展开修复与验证详情'"))
  // 抽屉数据失效后必须复位本地开关，避免下次 hasChanges=true 时未经点击自动弹出；不重置详情展开状态。
  const pipelineBlock = sourceSlice(panel, 'function PipelineBlock(', '/** 一条问题')
  assert.ok(pipelineBlock.includes('useEffect(() => {'))
  assert.match(pipelineBlock, /if \(!specChanges\.hasChanges\) setSpecOpen\(false\)/)
  assert.match(pipelineBlock, /\[specChanges\.hasChanges\]/)
  assert.match(pipelineBlock, /if \(!hasFixDetails\) setFixOpen\(false\)/)
  assert.match(pipelineBlock, /\[hasFixDetails\]/)
  assert.equal(pipelineBlock.includes('setDetailsOpen(false)'), false, '刷新/失效不得重置分析详情的展开状态')

  // 旧 001 不再有单独分支：无 brief 也走同一 BriefBlock + 分析详情入口。
  assert.equal(panel.includes('!hasBrief'), false, '旧 001 的 !hasBrief 独立分支必须移除')
  assert.equal(panel.includes('const limit = 140'), false, '旧的 140 字摘要折叠必须移除')
  assert.equal(panel.includes('collapsible'), false)
  assert.equal(panel.includes('setOpen('), false, '旧 open 状态必须移除')
  assert.equal(panel.includes("'展开分析'"), false, '旧「展开分析」按钮必须移除')
  assert.ok(panel.includes('<BriefBlock pipeline={pipeline} />'))
  assert.ok(panel.indexOf('<BriefBlock pipeline={pipeline} />') < panel.indexOf('{hasAnalysisDetails ? ('))
  const detailsGate = sourceSlice(panel, 'const hasAnalysisDetails =', 'const hasFixDetails =')
  for (const token of ['hasBrief', 'analysisText.length > 0', 'pipeline.files', 'pipeline.steps', 'pipeline.spec', 'pipeline.plan']) {
    assert.ok(detailsGate.includes(token), `hasAnalysisDetails 必须包含旧字段：${token}`)
  }
  assert.ok(panel.includes('{hasAnalysisDetails ? ('))
  assert.ok(panel.indexOf('{hasAnalysisDetails ? (') < panel.indexOf('aria-expanded={detailsOpen}'))
  // 修复/验证详情入口只在有 fixSummary/fixReport/verification 时显示。
  const fixGate = sourceSlice(panel, 'const hasFixDetails =', '  // 刷新后')
  for (const token of ['fixText.length > 0', 'pipeline.fixReport', 'pipeline.verification']) {
    assert.ok(fixGate.includes(token), `hasFixDetails 必须包含：${token}`)
  }
  assert.ok(panel.includes('{hasFixDetails ? ('))

  const detailsStart = panel.indexOf('{detailsOpen ? (')
  assert.notEqual(detailsStart, -1)
  assert.ok(detailsStart > persistentRegion, '条件渲染的详情内容位于持久 aria-controls 区域 wrapper 内')
  // 详情条件渲染结束（后接 hasBrief 的 fragment 结束与旧 001 分支）。
  const detailsEnd = panel.indexOf('</>', detailsStart)
  assert.notEqual(detailsEnd, -1)
  const details = panel.slice(detailsStart, detailsEnd)
  const outside = panel.slice(0, detailsStart) + panel.slice(detailsEnd)
  assert.ok(details.includes('<b>分析详情：</b>'))
  assert.ok(details.includes("whiteSpace: 'pre-wrap'"))
  assert.ok(details.includes('相关文件：'))
  assert.ok(details.includes('步骤：'))
  assert.ok(details.includes('pipeline.spec ? <SpecBlock spec={pipeline.spec} verification={verificationIsCurrent(pipeline) ? pipeline.verification : undefined} /> : null'))
  assert.match(details, /pipeline.plan \? <details>.*<PlanBlock plan=\{pipeline.plan\} \/><\/details> : null/)
  assert.ok(details.includes('specChanges.hasChanges ? <SpecChangesBlock changes={specChanges} pipeline={pipeline} /> : null'))
  const specBlockIndex = details.indexOf('<SpecBlock ')
  const planBlockIndex = details.indexOf('<PlanBlock ')
  const specChangesIndex = details.indexOf('<SpecChangesBlock ')
  assert.ok(specBlockIndex >= 0 && planBlockIndex > specBlockIndex, '详情顺序：SpecBlock 在 PlanBlock 之前')
  assert.ok(specChangesIndex > planBlockIndex, 'SpecChangesBlock 必须在详情末尾（Spec/Plan 之后）')
  // 修复与验证详情：独立的默认折叠区域，内含 fixSummary/fixReport/verification。
  const fixStart = panel.indexOf('{fixOpen ? (')
  assert.notEqual(fixStart, -1)
  assert.ok(fixStart > detailsEnd, '修复与验证详情独立于分析详情区域')
  assert.ok(fixStart > persistentFixRegion, '修复验证条件内容位于其持久 aria-controls 区域 wrapper 内')
  const fixEnd = panel.indexOf('</>', fixStart)
  assert.notEqual(fixEnd, -1)
  const fixDetails = panel.slice(fixStart, fixEnd)
  assert.ok(fixDetails.includes('{fixText}'))
  assert.ok(fixDetails.includes('pipeline.fixReport ? <FixReportBlock report={pipeline.fixReport} /> : null'))
  assert.ok(fixDetails.includes('pipeline.verification ? <VerificationBlock verification={pipeline.verification} /> : null'))

  // 两个折叠区域之外始终可见：error、sddViolations、修复/提交/PR 摘要。
  const alwaysVisible = panel.slice(0, detailsStart) + panel.slice(detailsEnd, fixStart) + panel.slice(fixEnd)
  for (const token of [
    'sddViolations.length > 0 ?',
    'SDD 文档校验未通过',
    'pipeline.error ? (',
    'hasFix ? (',
    '分支 {pipeline.fixBranch}',
    '提交 {pipeline.fixCommitShort}',
    '打开 PR',
  ]) {
    assert.ok(alwaysVisible.includes(token), `折叠外必须保留：${token}`)
  }
  // fixSummary/fixReport/verification 的主体不得出现在折叠区域之外。
  assert.equal(alwaysVisible.includes('{fixText}'), false, 'fixSummary 必须在修复与验证详情折叠区内')
  assert.equal(alwaysVisible.includes('pipeline.fixReport ? <FixReportBlock report={pipeline.fixReport} /> : null'), false)
  assert.equal(alwaysVisible.includes('pipeline.verification ? <VerificationBlock verification={pipeline.verification} /> : null'), false)
  // 旧的外层 SDD 文档变更块已移除；Spec 改动只在分析详情内。
  assert.equal(panel.includes('SDD 文档变更'), false)
  assert.equal(panel.includes('sddChangesForDisplay'), false)
  assert.equal((panel.match(/展开分析详情/g) ?? []).length, 1, '分析详情按钮只有一处')
  assert.equal((panel.match(/展开修复与验证详情/g) ?? []).length, 1, '修复与验证详情按钮只有一处')
  assert.equal((panel.match(/<SpecBlock spec=\{pipeline\.spec\}/g) ?? []).length, 1,
    'SpecBlock 只在分析详情内渲染一次')
  assert.equal((panel.match(/<PlanBlock plan=\{pipeline\.plan\} \/>/g) ?? []).length, 1)
  // 018 重新识别、019 联合流程各有独立入口；诊断展示和任务折叠不发额外请求。
  assert.equal((panel.match(/fetch\(/g) ?? []).length, 4)
  assert.equal(panel.split("fetch('/dsh-spec-robot/joint'").length - 1, 1)
  assert.equal(panel.split("fetch('/dsh-spec-robot/rematch'").length - 1, 1)
  assert.ok(panel.includes('body: JSON.stringify({ id })'))
})

check('UI 源码契约（SpecChanges + IssuePanel）：只读组件、Drawer 属性/关闭方式、受 hasChanges 保护、按钮同行与接线', () => {
  const specSource = SPEC_CHANGES_SOURCE
  assert.ok(specSource.includes('export function SpecChangesBlock({ changes, pipeline, inDrawer = false }'))
  assert.ok(specSource.includes('export function SpecChangesDrawer({'))
  const block = sourceSlice(specSource, 'export function SpecChangesBlock(', '/** 只读的「Spec 改动」右侧抽屉')
  assert.ok(block.includes('Spec 文档改动'))
  assert.ok(block.includes('<PlannedChanges planned={planned} pipeline={pipeline} hasActual={actual.length > 0} />'))
  assert.ok(block.includes('<ActualChanges actual={actual} />'))
  assert.ok(block.includes('<CandidateChanges candidates={candidates} />'))
  assert.ok(specSource.includes('计划改动'))
  assert.ok(specSource.includes('实际改动'))
  assert.ok(specSource.includes('计划改动，点击修复后才会写入'))
  assert.ok(specSource.includes('候选（未确定，非授权目标）'))
  assert.ok(specSource.includes('（无文档文件）'))
  assert.ok(block.includes('changes?.planned'))
  assert.ok(block.includes('changes?.actual'))
  assert.ok(block.includes('changes?.candidates'))
  assert.ok(specSource.includes('candidates.map('))
  assert.ok(specSource.includes('feature.files'))
  assert.ok(specSource.includes('<Tag'))
  const drawer = specSource.slice(specSource.indexOf('export function SpecChangesDrawer('))
  assert.ok(drawer.includes('placement="right"'))
  assert.ok(drawer.includes('width={460}'))
  assert.ok(drawer.includes('destroyOnHidden'))
  assert.ok(drawer.includes('closable={false}'))
  assert.ok(drawer.includes('open={open}'))
  assert.ok(drawer.includes('onClose={onClose}'))
  assert.ok(drawer.includes('aria-label="关闭"'))
  assert.ok(drawer.includes('Spec 改动'))
  assert.ok(drawer.includes('<SpecChangesBlock changes={changes} pipeline={pipeline} inDrawer />'), '抽屉复用同一 SpecChangesBlock')
  assert.equal(/keyboard\s*=/.test(drawer), false, '不显式禁用 Esc 的 Drawer 默认 keyboard 行为')
  assert.equal(/maskClosable\s*=/.test(drawer), false)
  // 只有两个自绘关闭按钮的 onClick；没有保存/修复/提交/表单动作。
  assert.equal((specSource.match(/onClick=/g) ?? []).length, 2)
  assert.equal((specSource.match(/onClick=\{onClose\}/g) ?? []).length, 2)
  assert.equal(/(^|[^\w.])fetch\s*\(|XMLHttpRequest|EventSource/.test(specSource), false, '只读组件不得发起网络请求')
  assert.equal(specSource.includes('/dsh-spec-robot/'), false)
  assert.equal(specSource.includes('brief.analysis'), false)
  assert.equal(specSource.includes('brief.direction'), false)
  assert.equal(specSource.includes('brief.summary'), false)
  assert.match(specSource, /import type \{[^}]*\} from '\.\/pipelineView'/)
  assert.ok(specSource.includes("from 'antd'"))
  assert.ok(specSource.includes('Drawer'))

  const panel = ISSUE_PANEL_SOURCE
  assert.ok(panel.includes("import { SpecChangesBlock, SpecChangesDrawer } from './SpecChanges'"))
  assert.ok(panel.includes('const specChanges = specChangesForDisplay(pipeline)'))
  assert.ok(panel.includes('open={specOpen && specChanges.hasChanges}'))
  assert.ok(panel.includes('onClose={() => setSpecOpen(false)}'))
  // 分析详情按钮与「Spec 改动（N）」同一行；后者受 hasChanges 保护。
  const rowStart = panel.indexOf('{hasAnalysisDetails ? (')
  const rowEnd = panel.indexOf('{detailsOpen ? (', rowStart)
  assert.ok(rowStart >= 0 && rowEnd > rowStart)
  const buttonRow = panel.slice(rowStart, rowEnd)
  assert.ok(buttonRow.includes('展开分析详情'))
  assert.ok(buttonRow.includes('specChanges.hasChanges ? ('))
  assert.ok(buttonRow.includes('Spec 改动（${specChanges.changeCount}）'))
  assert.ok(buttonRow.includes('onClick={() => setSpecOpen(true)}'))
  assert.ok(buttonRow.includes('display: \'flex\''))
  assert.equal(buttonRow.includes('setDetailsOpen(false)'), false, '打开抽屉不改详情展开状态')
})

check('package.json：未新增 jsdom/testing-library/react-renderer 等测试依赖，React 仍 external', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  const devNames = Object.keys(pkg.devDependencies ?? {})
  assert.deepEqual(
    devNames.filter((name) => name === 'jsdom' || name === 'react-test-renderer' || name === 'react-dom' || name.startsWith('@testing-library/')),
    [],
  )
  assert.equal((pkg.dependencies ?? {}).jsdom, undefined)
  assert.equal((pkg.dependencies ?? {})['react-dom'], undefined)
  assert.deepEqual(pkg.dsh.client.external, ['react', 'react-dom'])
})

check('verificationIsCurrent：analysisId / fixCommit / verdict 全匹配才算当前', () => {
  assert.equal(verificationIsCurrent(pipeline()), true)
  assert.equal(verificationIsCurrent(pipeline({ analysisId: 'other' })), false)
  assert.equal(verificationIsCurrent(pipeline({ fixCommit: 'other' })), false)
  assert.equal(verificationIsCurrent(pipeline({ verification: { ...VERIFIED, verdict: 'weird' } })), false)
  assert.equal(verificationIsCurrent(pipeline({ verification: undefined })), false)
  assert.equal(verificationIsCurrent(pipeline({ analysisId: undefined })), false)
  assert.equal(verificationIsCurrent(pipeline({ fixCommit: undefined })), false)
  assert.equal(verificationIsCurrent(undefined), false)
  assert.equal(verificationIsCurrent(null), false)
  assert.equal(verificationIsCurrent({ status: 'verified' }), false)
})

check('004 有疑问时展示确认，不再直接发起修复；验收方式固定列', () => {
  assert.doesNotMatch(ISSUE_PANEL_SOURCE, /onClick=\{\(\) => onFix\(issue.id\)\}/)
  assert.match(ISSUE_PANEL_SOURCE, /gridTemplateColumns/)
  assert.ok(ISSUE_PANEL_SOURCE.includes('<ReviewDialog'))
  const dialog = readFileSync(new URL('../src/client/Review.tsx', import.meta.url), 'utf8')
  assert.match(dialog, /确认方案并修复/)
  assert.match(dialog, /补充并重新分析/)
  assert.match(dialog, /onCancel=\{onCancel\}/)
  assert.ok(!dialog.includes('fetch('))
})

check('004 抽屉顶部关闭操作在标题左侧，不与窗口按钮重叠', () => {
  const title = sourceSlice(SPEC_CHANGES_SOURCE, 'title={(', 'footer={(')
  assert.ok(title.indexOf('aria-label="关闭"') >= 0 && title.indexOf('aria-label="关闭"') < title.indexOf('Spec 改动'))
})

check('004 原文优先且兼容旧摘要，长文本按 Unicode 码点截断', () => {
  const text = '😀'.repeat(141)
  assert.deepEqual(feedbackForDisplay({sourceText: text, summary: '摘要'}), {label: '用户反馈', text, preview: '😀'.repeat(139) + '…'})
  assert.deepEqual(feedbackForDisplay({sourceText: ' ', summary: '摘要'}), {label: '问题摘要', text: '摘要', preview: '摘要'})
  assert.equal(feedbackForDisplay({}).text, '')
})

check('004 待确认不能直接修复，确认绑定分析代次且与发布凭据隔离', () => {
  const normal = pipeline({status: 'analyzed'})
  const pending = pipeline({status: 'analyzed', spec: {...SPEC, openQuestions: [' ', '确认？', null]}})
  assert.deepEqual(reviewItems(pending.spec.openQuestions), ['确认？'])
  assert.deepEqual(reviewAction(normal, 'fix'), {kind: 'fix', analysisId: 'analysis-1'})
  assert.equal(reviewAction(normal, 'confirm'), null)
  assert.equal(reviewAction(pending, 'fix'), null)
  assert.deepEqual(reviewAction(pending, 'confirm'), {kind: 'fix', analysisId: 'analysis-1', confirmAssumptions: true})
  assert.equal(reviewAction({...pending, analysisId: undefined}, 'confirm'), null)
})

check('004 补充信息仅启动分析，空白及超长不发请求', () => {
  const pending = pipeline({status: 'analyzed', spec: {...SPEC, openQuestions: ['哪个页面？']}})
  assert.deepEqual(reviewAction(pending, 'clarify', ' 统计页 '), {kind: 'analyze', analysisId: 'analysis-1', clarification: '统计页'})
  assert.equal(reviewAction(pending, 'clarify', '  '), null)
  assert.equal(reviewAction(pending, 'clarify', 'a'.repeat(1001)), null)
  assert.equal(reviewAction(pending, 'clarify', 'a'.repeat(1000)).kind, 'analyze')
})

check('022 业务审阅兼容历史内容，三题需独立选择且绑定当前方案', () => {
  const legacy = view.reviewProjection({ spec: SPEC, plan: PLAN }, [])
  assert.equal(legacy.need, SPEC.desiredBehavior)
  assert.deepEqual(legacy.decisions, [])
  const decisions = ['甲','乙','丙'].map((question,i) => ({ id:`Q${i}`, question, options:[{label:'保留'},{label:'移除'}], recommendedIndex:0, required:true }))
  const record = {reviewVersion:'v',review:{decisions}}
  const answers = [{id:'Q0',choiceIndex:0},{id:'Q1',choiceIndex:1},{id:'Q2',customText:'其他'}]
  assert.equal(view.reviewInput(record, answers, '', true).length,'1. 保留\n2. 移除\n3. 其他'.length)
  assert.throws(()=>view.reviewInput(record, answers.slice(1), '', true))
  assert.throws(()=>view.reviewInput(record, answers, '超'.repeat(1000), true))
  assert.throws(()=>view.reviewInput(record, [{id:'Q0',choiceIndex:3}], '', false))
  assert.throws(()=>view.reviewInput({reviewVersion:'v',review:{decisions:[{...decisions[0],recommendedIndex:9}]}},[], '',false))
})

check('联合待选事项按钮打开专用弹窗，结构化题目优先，旧题兼容，确认后隐藏', () => {
  const question = '是否允许隐藏全部七个业务列？'
  const decision = { id: 'Q1', question, required: true, options: [{label:'至少保留一个业务列'}, {label:'全部隐藏'}], recommendedIndex: 0 }
  const joint = {runId:'current', status:'planned', review:{decisions:[decision]}, questions:[question]}
  assert.deepEqual(view.pendingJointDecisions(joint), [decision])
  assert.deepEqual(view.pendingJointDecisions({...joint, review:undefined}), [{question}])
  assert.deepEqual(view.pendingJointDecisions({...joint, review:undefined, questions:[]}), [])
  for (const status of ['analyzing','fixing','verifying','partial','published','failed']) {
    assert.deepEqual(view.pendingJointDecisions({...joint, status}), [])
  }
  const panel = readFileSync(new URL('../src/client/JointPanel.tsx', import.meta.url), 'utf8')
  assert.match(panel.slice(0, panel.indexOf('<details')), /open\('decisions'\).*待选事项（\{pending.length\}）/)
  assert.ok(!panel.includes('pending.map('))
})

check('待选事项提交只生成重分析请求，须答完必答，拒绝旧轮和空文字题', () => {
  const joint = {runId:'current', status:'planned', reviewVersion:'v2', review:{decisions:['Q1','Q2'].map(id =>
    ({id, question:id, required:true, options:[{label:'保留'},{label:'隐藏'}],recommendedIndex:0}))}}
  const answers = [{id:'Q1',choiceIndex:1},{id:'Q2',customText:'仅此页面'}]
  assert.throws(() => view.decisionInput(joint, answers.slice(0,1), '补充'), /第 2 题/)
  const fields = view.decisionInput(joint, answers, ' 补充 ').fields
  const model = {id:14,joint,analyze:true,fix:false}
  assert.deepEqual({...view.jointBody(model,'analyze','current'),...fields},
    {id:14,action:'analyze',runId:'current',reviewVersion:'v2',decisions:answers,clarification:'补充'})
  assert.throws(() => view.jointBody(model,'analyze','old'))
  const legacy = {runId:'current',status:'planned',questions:['保留？']}
  assert.throws(() => view.decisionInput(legacy, [], ' '))
  assert.deepEqual(view.decisionInput(legacy, [], '保留').fields, {clarification:'保留'})
})

check('022 联合卡片与弹窗共享业务正文，预览不再平铺接口约定', () => {
  const panel = readFileSync(new URL('../src/client/JointPanel.tsx', import.meta.url), 'utf8')
  const review = readFileSync(new URL('../src/client/Review.tsx', import.meta.url), 'utf8')
  assert.ok(panel.includes('<PlanContent') && review.includes('<PlanContent'))
  assert.ok(!panel.includes('{joint.contract}'))
  assert.match(review, /<details><summary[^>]*>技术实现详情/)
  assert.match(review, /<details><summary[^>]*>执行环境/)
  const joint = {runId:'current',summary:'长方案',contract:'接口',review:{need:'自定义列',steps:['保存布局'],criteria:['同步生效'],decisions:[]}}
  assert.equal(view.reviewProjection(joint, []).need,'自定义列')
  assert.deepEqual(view.reviewProjection(joint, []).steps,['保存布局'])
})

let failed = 0
for (const [name, fn] of checks) {
  try {
    await fn()
    console.log(`PASS  ${name}`)
  } catch (error) {
    failed += 1
    console.log(`FAIL  ${name}\n      ${error instanceof Error ? error.stack ?? error.message : String(error)}`)
  }
}
console.log(`\n${checks.length - failed}/${checks.length} passed`)
process.exit(failed === 0 ? 0 : 1)
