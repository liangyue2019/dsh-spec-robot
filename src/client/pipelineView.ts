/**
 * 面板流水线的纯展示逻辑（不依赖 React / antd，Node 离线测试可直接 import）。
 *
 * `panelActions` 严格对应 `contracts/http-routes.md` §5 的按钮门禁表；
 * Host 端的 `startAnalysis/startFix/publishFix` 仍是最终守门。
 */
import type { Board, ChannelDiagnostic, Issue, IssuePipeline, IssueStatus, ReviewPlan, ReviewRecord, DecisionAnswer, JointRun, ProjectTask } from './types'

/** 旧版 Host 和停用渠道不显示状态，不透传未知错误文本。 */
function channelStatusLabel(status?: string): string {
  switch (status) {
    case undefined:
    case 'disabled': return ''
    case 'unconfigured': return '待配置'
    case 'connecting': return '连接中'
    case 'ready': return '已连接'
    case 'reconnecting': return '重连中'
    case 'disconnected': return '已断开'
    case 'error': return '连接异常'
    case 'stopped': return '已停止'
    case 'idle': return '空闲'
    case 'open': return '连接已打开'
    case 'closed': return '连接已关闭'
    case 'unsupported': return '不支持'
    default: return '状态未知'
  }
}

export function botStatusLabel(status: string) {
  return status === 'disabled' ? '已停用' : channelStatusLabel(status) || '状态未知'
}

export function sourceLabel(source: { platform?: string; botName?: string }) {
  const platform = platformLabel(source.platform)
  const name = source.botName?.trim()
  return name && name.toLowerCase() !== platform.toLowerCase() ? `${platform} · ${name}` : platform
}

export function channelStatuses(board: Board | null) {
  const rows = board?.channelDiagnostics
  if (Array.isArray(rows) && (!rows.length || rows.some(row => row.botId))) {
    return rows.map(row => ({ label: `${sourceLabel(row)}：${botStatusLabel(row.status)}`, ready: row.status === 'ready', disabled: row.status === 'disabled' }))
  }
  const channels = [['wecom', board?.wecomStatus], ['feishu', board?.feishuStatus]] as const
  return channels.flatMap(([platform, status]) => {
    const text = channelStatusLabel(status)
    return text ? [{ label: `${platformLabel(platform)}：${text}`, ready: status === 'ready' }] : []
  })
}

function diagnosticTime(ms: number): string {
  return ms > 0 && Number.isFinite(new Date(ms).getTime())
    ? new Date(ms).toLocaleString('zh-CN', { hour12: false }) : '暂无'
}

/** Host 仅返回受控的中文阶段标签。逐字段展示，不转储整行。 */
export function diagnosticCards(rows?: ChannelDiagnostic[]) {
  if (!Array.isArray(rows)) return []
  return rows.map(row => {
    const status = botStatusLabel(row.status)
    const type = ['text', 'image', 'post', 'mixed', 'group', 'c2c', 'voice', 'file', 'video', 'audio', 'other'].includes(row.lastType) ? row.lastType : '未知'
    const code = /^-?\d+$/.test(row.lastCode) ? `（错误码 ${row.lastCode}）` : ''
    const error = row.lastError ? `最近错误：${row.lastError}${code} · ${diagnosticTime(row.lastErrorAt)}` : ''
    const metrics = [
      { label: '收件', value: row.received }, { label: '处理', value: row.processed },
      { label: '回复成功', value: row.replied }, { label: '回复失败', value: row.replyFailed },
    ]
    const lines = [
      `统计起点：${diagnosticTime(row.startedAt)}`,
      row.received ? `收件 ${row.received} · 最近 ${diagnosticTime(row.lastReceivedAt)} · 类型 ${type}` : '收件 0 · 尚未收到消息回调',
      `解析成功 ${row.parsed} · 失败 ${row.parseFailed}`,
      `过滤 ${row.filtered}` + (row.lastFilter ? ` · 最近：${row.lastFilter} · ${diagnosticTime(row.lastFilterAt)}` : ''),
      `处理 ${row.processed} · 最近分类：${row.lastVerdict || '暂无'}`,
      `回复成功 ${row.replied} · 失败 ${row.replyFailed}` + (row.lastReplyAt ? ` · 最近回复 ${diagnosticTime(row.lastReplyAt)}` : ''),
      error || '最近错误：暂无',
    ]
    return { title: `${sourceLabel(row)} · ${status}`, lines, metrics, error,
      lastReceived: diagnosticTime(row.lastReceivedAt), lastReply: diagnosticTime(row.lastReplyAt) }
  })
}

function platformKey(platform?: string): string {
  if (platform === undefined) return 'qq'
  return typeof platform === 'string' && platform.trim() ? platform.trim() : '未知来源'
}

export function platformLabel(platform?: string): string {
  const key = platformKey(platform)
  switch (key) {
    case 'qq': return 'QQ'
    case 'wecom': return '企业微信'
    case 'feishu': return '飞书'
    default: return key
  }
}

export const sourceOptions = ['qq', 'feishu', 'wecom'].map(value => ({ value, label: platformLabel(value) }))

// 仅用于筛选，不作为真实 projectId 提交。旧问题缺失字段，显式 null 才是待分配。
export const UNASSIGNED = ':unassigned'

export function issueReady(ready: ReadonlySet<string>, id: Issue['projectId']) {
  return id !== null && ready.has(id ?? 'default')
}

export function assignmentOptions(projects?: Board['projects']) {
  return (projects ?? []).filter(p => !p.archived).map(p => ({ value: p.id, label: p.key ? `${p.name} · #${p.key}` : p.name }))
}

/** 同一平台的所有机器人合并计数，清空来源后显示全部。 */
export function filterBoard(all: readonly Issue[], source: string, status: IssueStatus | 'all', projectId = '') {
  const counts = { all: 0, open: 0, doing: 0, review: 0, done: 0 }
  const issues: Issue[] = []
  let unassigned = 0
  for (let i = all.length - 1; i >= 0; i--) {
    let issue = all[i]
    if (source && source !== platformKey(issue.platform)) continue
    if (projectId && issue.tasks) {
      const task = issue.tasks.find(item => item.projectId === projectId)
      if (!task) continue
      issue = { ...issue, projectId, tasks: [task], status: task.status }
    }
    const matchesStatus = status === 'all' || issue.status === status
    if (matchesStatus && issue.projectId === null) unassigned++
    if (projectId && projectId !== (issue.projectId === null ? UNASSIGNED : issue.projectId ?? 'default')) continue
    counts.all++
    counts[issue.status]++
    if (matchesStatus) issues.push(issue)
  }
  return { counts, issues, unassigned }
}

export function reviewItems(items: unknown): string[] {
  return Array.isArray(items) ? items.flatMap(item => typeof item === 'string' && item.trim() ? [item.trim()] : []) : []
}

export function feedbackForDisplay(issue: Pick<Issue, 'sourceText' | 'summary'>) {
  const source = issue.sourceText?.trim()
  const text = source || issue.summary?.trim() || ''
  const points = Array.from(text)
  return { label: source ? '用户反馈' : '问题摘要', text, preview: points.length > 140 ? points.slice(0, 139).join('') + '…' : text }
}

export function reviewProjection(record: IssuePipeline | JointRun, parts: IssuePipeline[]) {
  const review = record.review
  const single = 'runId' in record ? undefined : record
  const pipelines = single ? [single] : parts
  const criteria = pipelines.flatMap(p => p.spec?.acceptanceCriteria?.map(a => a.text) ?? [])
  return {
    need: review?.need || single?.spec?.desiredBehavior || single?.brief?.summary || record.summary,
    effects: review?.effects ?? pipelines.flatMap(p => reviewItems([p.spec?.desiredBehavior])),
    steps: review?.steps ?? [],
    assumptions: review?.assumptions ?? pipelines.flatMap(p => reviewItems(p.spec?.assumptions)),
    criteria: review?.criteria ?? criteria,
    risks: review?.risks ?? pipelines.flatMap(p => reviewItems(p.plan?.risks)),
    decisions: review?.decisions ?? [],
    questions: reviewItems('runId' in record ? record.questions : record.spec?.openQuestions),
  }
}

/** 只展示当前联合方案需答复的问题，不重复合并各项目分析原题。 */
export function pendingJointDecisions(joint?: JointRun): Array<ReviewPlan['decisions'][number] | { question: string }> {
  if (joint?.status !== 'planned') return []
  const { decisions, questions } = reviewProjection(joint, [])
  return decisions.length ? decisions : questions.map(question => ({ question }))
}

// 专用答题弹窗要求答完全部结构化题目；旧版文字题只接受非空补充。
export function decisionInput(record: JointRun, values: DecisionAnswer[], note: string) {
  if (!pendingJointDecisions(record).length) throw new Error('待选事项已变化，请刷新后重试。')
  return reviewInput(record, values, note, !!record.review?.decisions.length)
}

export function reviewInput(record: ReviewRecord, values: DecisionAnswer[], note: string, confirm: boolean) {
  const items = record.review?.decisions ?? []
  const lines: string[] = []
  const answers: DecisionAnswer[] = []
  if (new Set(values.map(v => v.id)).size !== values.length || values.some(v => !items.some(d => d.id === v.id))) throw new Error('题目已变化，请重新审阅。')
  items.forEach((d,i) => {
    if (!Number.isInteger(d.recommendedIndex) || !d.options?.[d.recommendedIndex]) throw new Error('推荐选项无效，请重新分析。')
    const v = values.find(a => a.id === d.id)
    if (!v && !confirm) return
    const answer = v && ('customText' in v ? v.customText.trim() : Number.isInteger(v.choiceIndex) && d.options[v.choiceIndex]?.label)
    if (!v || !answer) throw new Error(`请先回答第 ${i+1} 题。`)
    answers.push(v)
    lines.push(`${i+1}. ${answer}`)
  })
  if (note.trim()) lines.push(note.trim())
  const length = lines.join('\n').length
  if (length > 1000) throw new Error(`答复共 ${length} 字，最多 1000 字。`)
  if (!confirm && !length) throw new Error('请填写答复或补充信息后再分析。')
  return { length, fields: { ...(record.review && {reviewVersion: record.reviewVersion, decisions: answers}), ...(note.trim() && {clarification:note.trim()}) } }
}

export type ReviewAction = (
  | { kind: 'fix'; analysisId: string; confirmAssumptions?: true }
  | { kind: 'analyze'; analysisId: string }
) & { reviewVersion?: string; decisions?: DecisionAnswer[]; clarification?: string }

export type ActionKind = 'analyze' | 'fix' | 'publish' | 'publish-confirm'

export type JointAction = 'analyze' | 'fix' | 'publish'

function currentIntegration(joint: JointRun, tasks: ProjectTask[]) {
  const result = joint.integration
  if (!joint.requiresIntegration && !result) return !tasks.some(t => t.pipeline?.verification?.testRun?.source === 'joint')
  if (result?.status !== 'passed' || result.runId !== joint.runId || !result.evidence?.trim() ||
    !Array.isArray(result.projects) || result.projects.length !== tasks.length) return false
  return tasks.every(({ projectId, pipeline }) => {
    const test = pipeline?.verification?.testRun
    if (!pipeline || test?.status !== 'passed' || !test.ran || test.commit !== pipeline.fixCommit) return false
    if (pipeline.projectConfig?.testCommand ? test.source === 'joint' || test.command !== pipeline.projectConfig.testCommand
      : test.source !== 'joint' || test.runId !== joint.runId) return false
    return result.projects?.some(row => row?.projectId === projectId && row.analysisId === pipeline.analysisId &&
      row.commit === pipeline.fixCommit && row.evidence?.trim())
  })
}

/** 仅在整单上判定是否启用联合入口，分项目视图不能改变执行边界。 */
export function jointView(board: Board, id: number) {
  const issue = board.issues.find(row => row.id === id)
  if (!issue?.tasks || issue.tasks.length < 2) return
  const { tasks, joint } = issue
  // 仅保留 017 已开始的独立流水线；手动修改状态不构成独立分析进度。
  if (!joint && tasks.some(task => task.pipeline)) return
  const participants = tasks.map(task => {
    const project = board.projects.find(item => item.id === task.projectId)
    return { task, project, name: project?.name ?? task.projectId }
  })
  const names = participants.map(row => row.name)
  const closed = participants.filter(({ task }) => !['open', 'doing'].includes(task.status)).map(row => row.name)
  // 分析前看当前配置；确认时以本轮快照为准，不把后续设置冒充已生效。
  const configs = participants.map(({ name, task, project }) => ({ name, config: joint ? task.pipeline?.projectConfig : project?.autoFix }))
  const requiresIntegration = joint ? joint.requiresIntegration : participants.some(({ project }) => project?.jointTestSupported)
  const owners = configs.filter(({ config }) => config?.jointTestCommand?.trim()).map(row => row.name)
  const missing = configs.filter(({ config }) => !config?.testCommand?.trim()).map(row => row.name)
  const warning = requiresIntegration
    ? owners.length === 1 ? '' : `${owners.length ? `${owners.join('、')} 重复配置了联合测试命令` : '未配置联合测试命令'}。请在「项目管理 → 编辑 → 联合测试命令」仅为一个参与项目配置，否则无法完整验收或发布。`
    : missing.length ? `${missing.join('、')} 未配置测试命令，无法完整验证或发布。` : ''
  const testWarning = warning && joint ? `${warning}修改后需重新联合分析。` : warning
  const published = tasks.some(({ pipeline: p }) => p?.prUrl || p?.prNumber || p?.publishedAt || p?.status === 'pr_ready')
  const analysisBlock = participants.filter(({ project: p }) => !p?.analysisReady || p.archived).map(row => row.name)
  const fixBlock = participants.filter(({ project: p }) => !p?.ready).map(row => row.name)
  const unavailable = !board.jointSupported ? '联合流程不可用，请检查工具开关和插件版本。'
    : board.autofix?.enabled === false ? '本机流水线已暂停。'
    : joint && !joint.runId ? '缺少联合轮次，请刷新后核对。'
    : !joint && closed.length ? `请先让助手将 ${closed.join('、')} 的任务状态改回待处理或处理中，再联合分析。`
    : analysisBlock.length ? `请核对项目归档状态和代码来源：${analysisBlock.join('、')}。` : ''
  const retryPublish = joint?.phase === 'publish' && ['verified', 'failed'].includes(joint.status)
  const pendingRemote = tasks.some(({ pipeline: p }) => p?.projectConfig?.repoUrl && p.status !== 'pr_ready')
  const stalePlan = joint?.status === 'planned' && ((!joint.requiresIntegration && participants.some(row => row.project?.jointTestSupported)) ||
    tasks.some(({ pipeline: p }) => p?.status !== 'analyzed' || p.jointRunId !== joint.runId))
  const staleApproval = retryPublish && pendingRemote && (!joint.passed || !currentIntegration(joint, tasks) || tasks.some(({ projectId, pipeline: p }) => {
    const approval = joint.approved?.find(entry => entry.projectId === projectId)
    return !approval || p?.projectConfig?.projectId !== projectId || p.jointRunId !== joint.runId
      || !['verified', 'pr_ready'].includes(p.status) || !verificationIsCurrent(p) || p.verification?.verdict !== 'verified'
      || approval.analysisId !== p.analysisId || approval.commit !== p.fixCommit || approval.repo !== p.projectConfig.repoUrl
  }))
  const block = unavailable || (stalePlan ? '项目分析与当前方案不一致，请重新联合分析。'
    : staleApproval ? '联合验收凭据缺失或已失效，不可发布。'
    : fixBlock.length ? `需先启用项目自动修复：${fixBlock.join('、')}。` : '')
  return {
    id, title: issue.title, joint, names, participants, block, testWarning,
    analyze: !unavailable && !published && joint?.phase !== 'publish' && (!joint || ['planned', 'failed', 'partial'].includes(joint.status)),
    fix: !block && !published && joint?.status === 'planned',
    publish: !block && retryPublish && pendingRemote,
  }
}

export type JointView = NonNullable<ReturnType<typeof jointView>>

/** 已打开的对话框只对当时展示的轮次有效；绝不发送从任务派生的 projectId。 */
export function jointBody(model: JointView, action: JointAction, runId?: string, draft = '') {
  if (!model[action] || runId !== model.joint?.runId) throw new Error('联合流程或项目权限已变化，请刷新后重新审阅。')
  const clarification = draft.trim()
  if (clarification.length > 1000) throw new Error('补充信息不可超过 1000 字。')
  return { id: model.id, action, ...(runId && { runId }), ...(action === 'fix' && { confirm: true }),
    ...(action !== 'publish' && clarification && { clarification }) }
}

/** 重新识别会替换整条问题的归属，不能用单项目面板裁剪后的 tasks 判断。 */
export function rematchBlock(board: Board | null, id: number, busy: boolean) {
  if (board?.rematchSupported !== true) return '当前服务不支持重新识别，请重载插件后刷新。'
  const original = board.issues.find(issue => issue.id === id)
  if (!original) return '找不到原问题，请刷新。'
  if (busy) return '该问题有操作正在进行，请稍后再试。'
  if (original.joint) return '已进入联合流程，不能替换项目分工。'
  if (original.status !== 'open' || original.pipeline || original.tasks?.some(task => task.status !== 'open' || task.pipeline)) {
    return '仅当问题及全部任务均待处理、尚未启动代码分析时，才能重新识别。'
  }
  return ''
}

export function confidenceLabel(value?: number) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) return ''
  if (value < .85 && value > .8499) return '<85%'
  return `${Number((value * 100).toFixed(2))}%`
}

/** 禁止从父项的兼容字段推断操作目标，必须传入任务投影或单项目问题。 */
export function actionBody(kind: ActionKind, issue: Pick<Issue, 'id' | 'projectId' | 'tasks' | 'correction' | 'pipeline'>, fields = {}) {
  if (issue.correction) throw new Error('归属已纠偏，请从问题级联合流程操作。')
  if (issue.pipeline?.correction && (kind !== 'analyze' || issue.pipeline.correction.status !== 'blocked')) {
    throw new Error('项目归属尚未确认，暂不能执行该操作。')
  }
  if (issue.tasks || issue.projectId === null) throw new Error('请先选择项目任务。')
  const target = issue.projectId === undefined ? { id: issue.id } : { id: issue.id, projectId: issue.projectId }
  if (kind === 'publish-confirm') return { ...target, confirm: true }
  return kind === 'publish' ? target : { ...fields, ...target }
}

/** 明确区分普通修复、确认假设、补充分析，永不发送发布确认字段。 */
export function reviewAction(pipeline: IssuePipeline, choice: 'fix' | 'confirm' | 'clarify', draft = ''): ReviewAction | null {
  const { analysisId } = pipeline
  if (!analysisId || pipeline.correction) return null
  const pending = reviewItems(pipeline.spec?.openQuestions).length > 0
  if (choice === 'clarify') {
    const clarification = draft.trim()
    return pending && clarification && clarification.length <= 1000 ? { kind: 'analyze', analysisId, clarification } : null
  }
  if (choice === 'confirm') return pending ? { kind: 'fix', analysisId, confirmAssumptions: true } : null
  return pending ? null : { kind: 'fix', analysisId }
}

const PIPELINE_STATUS_LABELS: Record<string, string> = {
  preparing: '准备中',
  analyzing: '分析中',
  analyzed: '已分析',
  failed: '分析失败',
  fixing: '修复中',
  fixed: '已修复（待推送）',
  fix_failed: '修复失败',
  verifying: '验证中',
  verified: '已验证',
  verify_partial: '部分验证',
  verify_failed: '验证失败',
  pr_ready: '已生成 PR 链接',
}

const VERDICT_LABELS: Record<string, string> = {
  verified: '已验证',
  partial: '部分验证',
  failed: '验证失败',
}

const CRITERION_STATUS_LABELS: Record<string, string> = {
  pass: '通过',
  fail: '失败',
  unverified: '未验证',
}

/** 流水线状态的中文标签；未知状态返回原字符串，绝不返回 undefined。 */
export function pipelineStatusLabel(status: string | undefined | null): string {
  if (!status) return '未知'
  return PIPELINE_STATUS_LABELS[status] ?? String(status)
}

/** 验证总体结论的中文标签。 */
export function verificationVerdictLabel(verdict: string | undefined | null): string {
  if (!verdict) return '未知'
  return VERDICT_LABELS[verdict] ?? String(verdict)
}

/** 逐条验收结论的中文标签。 */
export function criterionStatusLabel(status: string | undefined | null): string {
  if (!status) return '未知'
  return CRITERION_STATUS_LABELS[status] ?? String(status)
}

/** 验证结果是否对应当前 analysisId 与 fixCommit（Host `verificationIsCurrent` 的只读副本）。 */
export function verificationIsCurrent(pipeline: IssuePipeline | undefined | null): boolean {
  if (!pipeline) return false
  const verification = pipeline.verification
  if (!verification) return false
  if (!pipeline.analysisId || !pipeline.fixCommit) return false
  return verification.analysisId === pipeline.analysisId
    && verification.fixCommit === pipeline.fixCommit
    && ['verified', 'partial', 'failed'].includes(verification.verdict)
}

/** 当前 pipeline 是否存在当前代次的结构化规格与计划（至少 1 条 AC）。 */
function hasStructuredAnalysis(pipeline: IssuePipeline): boolean {
  const spec = pipeline.spec
  const plan = pipeline.plan
  if (!spec || !plan) return false
  if (!Array.isArray(spec.acceptanceCriteria) || spec.acceptanceCriteria.length === 0) return false
  if (pipeline.analysisId) {
    if (spec.analysisId !== pipeline.analysisId || plan.analysisId !== pipeline.analysisId) return false
  }
  return true
}

const FEATURE_PATH_PATTERN = /^specs\/[0-9]{3,}-[a-z0-9]+(?:-[a-z0-9]+)*$/
const FEATURE_ACTION_LABELS: Record<string, string> = { modify: '修改', create: '新建' }
/** 卡牌简述的显示上限（Unicode code point，含截断省略号）。 */
const BRIEF_SUMMARY_MAX_CODE_POINTS = 300

function isValidFeaturePath(value: unknown): value is string {
  if (typeof value !== 'string') return false
  if (value.length === 0 || value.length > 120) return false
  if (!FEATURE_PATH_PATTERN.test(value)) return false
  const slug = value.slice(value.indexOf('-') + 1)
  return slug.length <= 60
}

export interface BriefSummaryDisplay {
  /** 可直接渲染的简述；截断时已含末尾 `…`；空串表示无简述。 */
  summary: string
  /** 源文本超过 300 code point，已被显示层裁剪。 */
  truncated: boolean
  /** true = 由旧 002 的 analysis + direction 或旧 001 的 pipeline.summary 派生。 */
  legacy: boolean
}

/**
 * 卡牌简述的纯展示派生：新 summary 优先，否则把旧 002 analysis/direction 用「；」拼接；
 * 没有结构化 brief 的旧 001 记录则回退到旧 pipeline.summary。按 Unicode code point
 * 裁到总计不超过 300（超长取前 299 + '…'）。不修改入参、不写存储。
 */
export function briefSummary(pipeline: IssuePipeline | undefined | null): BriefSummaryDisplay {
  const empty: BriefSummaryDisplay = { summary: '', truncated: false, legacy: false }
  if (!pipeline) return empty
  const brief = pipeline.brief
  let text = ''
  let legacy = false
  if (brief && typeof brief === 'object') {
    // 有结构化 brief 时按既有优先级派生；stale brief 直接置空，不回退旧 summary。
    if (pipeline.analysisId && brief.analysisId && pipeline.analysisId !== brief.analysisId) return empty
    const modern = typeof brief.summary === 'string' ? brief.summary.trim() : ''
    if (modern.length > 0) {
      text = modern
    } else {
      const parts = [brief.analysis, brief.direction]
        .filter((value): value is string => typeof value === 'string')
        .map((value) => value.trim())
        .filter((value) => value.length > 0)
      text = parts.join('；')
      legacy = text.length > 0
    }
    if (text.length === 0) return empty
  } else {
    // 旧 001 兼容：没有 brief 对象时，用旧 pipeline.summary 显示层派生（不改存储）。
    const legacySummary = typeof pipeline.summary === 'string' ? pipeline.summary.trim() : ''
    if (legacySummary.length === 0) return empty
    text = legacySummary
    legacy = true
  }
  const points = Array.from(text)
  if (points.length <= BRIEF_SUMMARY_MAX_CODE_POINTS) {
    return { summary: text, truncated: false, legacy }
  }
  return {
    summary: `${points.slice(0, BRIEF_SUMMARY_MAX_CODE_POINTS - 1).join('')}…`,
    truncated: true,
    legacy,
  }
}

/**
 * 当前 pipeline 是否有一份与当前分析代次匹配、形状合法的 brief 与 SDD 上下文。
 * 客户端只做形状/代次门禁，不重复 git 基准树校验（Host 仍是最终门禁）。
 */
export function briefIsCurrent(pipeline: IssuePipeline | undefined | null): boolean {
  if (!pipeline) return false
  const brief = pipeline.brief
  const sdd = pipeline.sdd
  if (!brief || typeof brief !== 'object' || !sdd || typeof sdd !== 'object') return false
  if (!pipeline.analysisId) return false
  if (brief.analysisId !== pipeline.analysisId || sdd.analysisId !== pipeline.analysisId) return false
  const summary = typeof brief.summary === 'string' ? brief.summary.trim() : ''
  let textOk = false
  if (summary.length > 0) {
    // 新格式：trim 后非空且 ≤300 code point；超长不回退旧字段。
    textOk = Array.from(summary).length <= BRIEF_SUMMARY_MAX_CODE_POINTS
  } else {
    // 旧 002 v1 兼容：analysis 与 direction 都 trim 非空即可（不新增长度上限）。
    const analysis = typeof brief.analysis === 'string' ? brief.analysis.trim() : ''
    const direction = typeof brief.direction === 'string' ? brief.direction.trim() : ''
    textOk = analysis.length > 0 && direction.length > 0
  }
  if (!textOk) return false
  if (!Array.isArray(brief.featurePaths) || brief.featurePaths.length > 8) return false
  const seen = new Set<string>()
  for (const item of brief.featurePaths) {
    if (!item || typeof item !== 'object') return false
    if (!isValidFeaturePath(item.path)) return false
    if (item.action !== 'modify' && item.action !== 'create') return false
    const key = item.path.toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
  }
  if (sdd.enabled === true) return brief.featurePaths.length > 0
  if (sdd.enabled === false) return brief.featurePaths.length === 0
  return false
}

export interface BriefFeatureDisplay {
  path: string
  action: 'modify' | 'create'
  label: string
}

export interface BriefDisplay {
  features: BriefFeatureDisplay[]
  candidates: string[]
}

/** 把 brief 整理成面板展示数据；候选仅展示，永不进入 features（写入目标）。 */
export function briefFeatures(pipeline: IssuePipeline | undefined | null): BriefDisplay {
  const empty: BriefDisplay = { features: [], candidates: [] }
  const brief = pipeline?.brief
  if (!brief || typeof brief !== 'object') return empty
  const rawFeatures = Array.isArray(brief.featurePaths) ? brief.featurePaths : []
  const features: BriefFeatureDisplay[] = []
  for (const item of rawFeatures) {
    if (!item || typeof item !== 'object') continue
    if (typeof item.path !== 'string' || item.path.length === 0) continue
    if (item.action !== 'modify' && item.action !== 'create') continue
    features.push({ path: item.path, action: item.action, label: FEATURE_ACTION_LABELS[item.action] })
  }
  const candidates = Array.isArray(brief.candidates)
    ? brief.candidates.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : []
  return { features, candidates }
}

export interface SddChangeDisplay {
  path: string
  action: 'modify' | 'create'
  label: string
  files: string[]
  created: string[]
}

/** 仅返回与当前 analysisId + fixCommit 匹配的 SDD 文档改动；过期/旧记录返回空数组。 */
export function sddChangesForDisplay(pipeline: IssuePipeline | undefined | null): SddChangeDisplay[] {
  if (!pipeline) return []
  const changes = pipeline.sddChanges
  if (!changes || typeof changes !== 'object') return []
  if (!pipeline.analysisId || !pipeline.fixCommit) return []
  if (changes.analysisId !== pipeline.analysisId || changes.fixCommit !== pipeline.fixCommit) return []
  if (!Array.isArray(changes.features) || changes.features.length === 0) return []
  const result: SddChangeDisplay[] = []
  for (const item of changes.features) {
    if (!item || typeof item !== 'object') continue
    if (typeof item.path !== 'string' || item.path.length === 0) continue
    if (item.action !== 'modify' && item.action !== 'create') continue
    result.push({
      path: item.path,
      action: item.action,
      label: FEATURE_ACTION_LABELS[item.action],
      files: Array.isArray(item.files) ? item.files.filter((file): file is string => typeof file === 'string') : [],
      created: Array.isArray(item.created) ? item.created.filter((file): file is string => typeof file === 'string') : [],
    })
  }
  return result
}

export type SpecChangeStage = 'none' | 'planned' | 'actual' | 'both'

export interface SpecChangesDisplay {
  stage: SpecChangeStage
  /** 分析阶段计划的 feature 路径（仅 briefIsCurrent 的当前 brief）。 */
  planned: BriefFeatureDisplay[]
  /** 修复后的实际 SDD 文档改动（仅当前 analysisId + fixCommit 的 sddChanges）。 */
  actual: SddChangeDisplay[]
  /** 当前 brief 的候选（仅展示；不计入口/数量，不授权）。 */
  candidates: string[]
  hasChanges: boolean
  /** planned + actual 的不同 path 数（不含 candidates）。 */
  changeCount: number
}

/**
 * 「Spec 改动」只读视图的唯一派生入口：计划来自当前 brief.featurePaths，
 * 实际来自当前 sddChanges；候选只展示。SDD 关闭时一律为空。
 */
export function specChangesForDisplay(pipeline: IssuePipeline | undefined | null): SpecChangesDisplay {
  const empty: SpecChangesDisplay = {
    stage: 'none',
    planned: [],
    actual: [],
    candidates: [],
    hasChanges: false,
    changeCount: 0,
  }
  if (!pipeline || pipeline.sdd?.enabled !== true) return empty
  const actual = sddChangesForDisplay(pipeline)
  const current = briefIsCurrent(pipeline) ? briefFeatures(pipeline) : { features: [], candidates: [] }
  const planned = current.features
  const candidates = current.candidates
  const hasChanges = planned.length > 0 || actual.length > 0
  const stage: SpecChangeStage = planned.length > 0
    ? (actual.length > 0 ? 'both' : 'planned')
    : (actual.length > 0 ? 'actual' : 'none')
  const changeCount = new Set([
    ...planned.map((feature) => feature.path),
    ...actual.map((change) => change.path),
  ]).size
  return { stage, planned, actual, candidates, hasChanges, changeCount }
}

/** 与 Host `canStartAnalysis` 一致的按钮侧分析门禁。 */
function canAnalyze(pipeline: IssuePipeline | null | undefined): boolean {
  if (!pipeline) return true
  if (['preparing', 'analyzing', 'fixing', 'verifying'].includes(pipeline.status)) return false
  if (pipeline.prNumber || pipeline.prUrl || pipeline.publishedAt || pipeline.status === 'pr_ready') return false
  return true
}

/** 012 的 ready 已包含总开关；只有旧 Host 的默认项目可回退到全局 ready。 */
export function readyProjects(board: Board | null, capability: 'ready' | 'analysisReady' = 'ready'): Set<string> {
  const ids = new Set<string>()
  if (!board || board.autofix?.enabled === false) return ids
  if (board.projects?.some(project => typeof project.ready === 'boolean')) {
    for (const project of board.projects) {
      if ((project[capability] ?? project.ready) === true && !project.archived) ids.add(project.id)
    }
  } else if (board.autofix?.ready === true) {
    ids.add('default')
  }
  return ids
}

export interface PanelActions {
  analyze: boolean
  fix: boolean
  publish: boolean
  confirmPartial: boolean
}

/**
 * 计算面板上四个动作的可用性。
 * - `verifying` 期间全部禁用；
 * - `verify_partial` 需要显式确认，`publish` 与 `confirmPartial` 同时为 true（按钮侧只渲染确认按钮）；
 * - 旧 `fixed`/旧 `analyzed` 缺 spec+plan 时不提供修复/发布，只允许重新分析。
 */
export function panelActions(pipeline: IssuePipeline | undefined | null, autofixReady: boolean, analysisReady = autofixReady): PanelActions {
  const none: PanelActions = { analyze: false, fix: false, publish: false, confirmPartial: false }
  if (!analysisReady) return none
  if (pipeline?.correction) return { ...none, analyze: pipeline.correction.status === 'blocked' && canAnalyze(pipeline) }
  if (!autofixReady) return { ...none, analyze: canAnalyze(pipeline) }
  if (!pipeline) return { ...none, analyze: true }

  const status = pipeline.status
  if (['preparing', 'analyzing', 'fixing', 'verifying'].includes(status)) return none
  if (pipeline.projectConfig && !pipeline.projectConfig.repoUrl && ['verified', 'verify_partial'].includes(status)) {
    return { ...none, analyze: canAnalyze(pipeline) }
  }
  const structured = hasStructuredAnalysis(pipeline)
  const briefCurrent = briefIsCurrent(pipeline)
  const current = verificationIsCurrent(pipeline)
  const published = Boolean(pipeline.prNumber || pipeline.prUrl || pipeline.publishedAt || status === 'pr_ready')

  switch (status) {
    case 'analyzed':
    case 'fix_failed':
      return { analyze: canAnalyze(pipeline), fix: structured && briefCurrent, publish: false, confirmPartial: false }
    case 'verify_failed':
      return { analyze: canAnalyze(pipeline), fix: structured && briefCurrent, publish: false, confirmPartial: false }
    case 'failed':
      return { analyze: canAnalyze(pipeline), fix: false, publish: false, confirmPartial: false }
    case 'verified': {
      if (current && pipeline.verification?.verdict === 'verified'
        && pipeline.fixBranch && pipeline.fixCommit && !published) {
        return { analyze: false, fix: false, publish: true, confirmPartial: false }
      }
      return { analyze: canAnalyze(pipeline), fix: false, publish: false, confirmPartial: false }
    }
    case 'verify_partial': {
      if (current && pipeline.verification?.verdict === 'partial'
        && pipeline.fixBranch && pipeline.fixCommit && !published) {
        return { analyze: false, fix: false, publish: true, confirmPartial: true }
      }
      return { analyze: canAnalyze(pipeline), fix: false, publish: false, confirmPartial: false }
    }
    case 'fixed':
      // 历史「已修复（待推送）」不允许直接发布（FR-024）；有当前 spec/plan 且无有效验证时可重新修复。
      return {
        analyze: canAnalyze(pipeline),
        fix: structured && briefCurrent && !current,
        publish: false,
        confirmPartial: false,
      }
    case 'pr_ready':
      return none
    default:
      return { analyze: canAnalyze(pipeline), fix: false, publish: false, confirmPartial: false }
  }
}
