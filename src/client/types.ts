/** 客户端插件运行时可用的最小 DSH 契约（不依赖任何 @deepseek-ai 包）。 */
import type { ReactElement } from 'react'

/** 插槽注册参数。 */
export interface SlotRegistrationOptions {
  name: string
  /** list 插槽的单元 key。 */
  id?: string
  /** keyed 插槽的分发 key（`main` 用）。 */
  key?: string
  order?: number
  label?: string | (() => string)
}

/** 组件收到的宿主属性（我们只用到 panel 图标那一组）。 */
export interface SlotProps {
  size?: number
  active?: boolean
  t?: (key: string) => string
}

/** 一次配置写入操作（Host 的 SettingsPathOp 视图）。 */
export type SettingsPathOp =
  | { op: 'set'; path: string[]; value: unknown }
  | { op: 'unset'; path: string[] }

/** 配置表单的快照：Host 已接受的值 + 写入栅栏。 */
export interface ConfigFormSnapshot {
  status: 'loading' | 'ready' | 'unavailable'
  value: Record<string, unknown> | undefined
  base?: unknown
  user?: unknown
  revision: number | undefined
  writable: boolean
}

/** 插件管理页交给配置页的表单句柄。 */
export interface ConfigPageForm {
  state: ConfigFormSnapshot
  mutate: (ops: readonly SettingsPathOp[], expectedRevision?: number) => Promise<boolean>
}

/** `plugins.row.config` 插槽的属性。 */
export interface RowConfigProps {
  view: 'summary' | 'page'
  form?: ConfigPageForm | undefined
  t?: (key: string) => string
  /** 表单有未保存草稿时通知外层（抽屉用于关闭前确认）。 */
  onDirtyChange?: (dirty: boolean) => void
  onSessionOpened?: () => void
  /** 保存请求进行中时通知外层（抽屉据此暂时禁用关闭）。 */
  onSavingChange?: (saving: boolean) => void
}

/** Client 侧 Cordis 上下文里我们真正用到的那部分。 */
export interface ClientContext {
  slots: {
    inject: (slot: string, callback: () => () => void) => () => void
    register: <P>(options: SlotRegistrationOptions, component: (props: P) => ReactElement | null) => () => void
  }
  layout?: {
    selectPanel?: (panel: string | null) => void
  }
  /** 可选读取另一个客户端服务；服务未挂载时返回 undefined。 */
  get?: <T = unknown>(name: string) => T | undefined
  /** 可选：等待依赖就绪后再回调（Cordis 的 inject）。 */
  inject?: (deps: string[], callback: (scoped: ClientContext) => void) => (() => void) | void
}

export type IssueKind = 'bug' | 'optimization' | 'question' | 'other'
export type IssueSeverity = 'high' | 'medium' | 'low'
export type IssueStatus = 'open' | 'doing' | 'review' | 'done'

export interface IssueMedia {
  file: string
  url: string
  contentType: string
  width: number
  height: number
  bytes: number
}

export interface IssueQuote {
  text: string
  id: string
  messageType?: number
}

export interface ProjectTask {
  projectId: string
  assignment: string
  status: IssueStatus
  pipeline?: IssuePipeline
  updatedAt?: number
}

export interface RoutingDiagnostic {
  at: number
  elapsedMs: number
  manual: boolean
  attempted: boolean
  outcome: 'matched' | 'pending' | 'fallback' | 'unchanged' | 'direct'
  reason: string
  candidates: { projectId: string; name: string; confidence?: number; assignment?: string }[]
}

export interface ReviewPlan {
  need: string
  effects: string[]
  steps: string[]
  assumptions: string[]
  criteria: string[]
  risks: string[]
  decisions: {id: string; question: string; options: {label: string; impact?: string}[]; recommendedIndex: number; required: true}[]
}
export type DecisionAnswer = {id: string; choiceIndex: number} | {id: string; customText: string}
export interface ReviewRecord {
  review?: ReviewPlan
  reviewVersion?: string
  reviewAnswers?: DecisionAnswer[]
  answer?: string
}
export interface JointRun extends ReviewRecord {
  runId: string
  phase: 'analysis' | 'fix' | 'verify' | 'publish'
  status: 'preparing' | 'analyzing' | 'planned' | 'fixing' | 'verifying' | 'verified' | 'publishing' | 'published' | 'partial' | 'failed'
  summary?: string
  contract?: string
  clarification?: string
  answer?: string
  fixSummary?: string
  passed?: boolean
  requiresIntegration?: boolean
  integration?: {
    status: 'passed' | 'failed' | 'missing'
    runId: string
    evidence: string
    projects?: { projectId: string; analysisId: string; commit: string; evidence: string }[]
  }
  approved?: { projectId: string; analysisId: string; commit: string; repo: string }[]
  questions?: string[]
  batches?: string[][]
  error?: string
  verification?: string
  workspaceId?: string
  workspaceWarning?: string
  round?: number
  sessions?: Partial<Record<'analysis' | 'fix' | 'verify', string>>
}

export interface Issue {
  joint?: JointRun
  correction?: { reason: string; analysisId: string; sessionId: string }
  routingDiagnostic?: RoutingDiagnostic
  projectId?: string | null
  assignment?: string
  tasks?: ProjectTask[]
  routingReason?: string
  routingSource?: 'description'
  id: number
  kind: IssueKind
  severity?: IssueSeverity
  status: IssueStatus
  title: string
  summary?: string
  sourceText?: string
  /** 旧记录没有平台字段，按 QQ 展示，不推测账号。 */
  platform?: string
  accountId?: string
  botId?: string
  botName?: string
  conversation?: string
  reporter?: string
  createdAt: number
  quote?: IssueQuote | null
  media?: IssueMedia[]
  /** 自动修复流水线的状态（M1 只有只读分析）。 */
  pipeline?: IssuePipeline
}

/** 流水线阶段。 */
export type PipelineStatus =
  | 'preparing' | 'analyzing' | 'analyzed'
  | 'fixing' | 'fixed' | 'pr_ready' | 'fix_failed'
  | 'failed'
  | 'verifying' | 'verified' | 'verify_partial' | 'verify_failed'

/** 验收标准的验证方式：自动测试 / 人工检查。 */
export type AcceptanceCriterionVerifyBy = 'automated' | 'manual'

/** 一条可逐条核对的验收标准。 */
export interface AcceptanceCriterion {
  /** 稳定标识，格式 AC-<正整数>，如 AC-1；一次分析内唯一。 */
  id: string
  text: string
  verifyBy: AcceptanceCriterionVerifyBy
}

/** 一次分析产出的小型规格。 */
export interface AnalysisSpec {
  schemaVersion: 1
  analysisId: string
  repo: string
  baseRef: string
  baseSha: string
  createdAt: number
  desiredBehavior: string
  acceptanceCriteria: AcceptanceCriterion[]
  nonGoals: string[]
  assumptions: string[]
  openQuestions: string[]
}

/** 代码依据：文件，可带行号与说明。 */
export interface CodeEvidence {
  file: string
  line?: number
  note?: string
}

/** 逐条验收项的验证计划。 */
export interface VerificationPlanItem {
  acId: string
  how: string
}

/** 一次分析产出的评估/计划。 */
export interface AnalysisPlan {
  schemaVersion: 1
  analysisId: string
  createdAt: number
  rootCause: string
  codeEvidence: CodeEvidence[]
  changeScope: string[]
  verificationPlan: VerificationPlanItem[]
  risks: string[]
}

/** 本次分析建议修改或新建的 feature 路径。 */
export interface FeatureTarget {
  path: string
  action: 'modify' | 'create'
}

/** 分析会话提交、插件校验后写回的结构化分析简述（读取时兼容 002 旧记录）。 */
export interface AnalysisBrief {
  schemaVersion: 1 | 2
  analysisId: string
  /** 003 起新报告的卡牌简述（trim 后 1–300 个 Unicode code point）；旧 v1 记录没有它。 */
  summary?: string
  /** 仅旧 002 v1 记录读取兼容；003 起新报告不再写入。 */
  analysis?: string
  /** 仅旧 002 v1 记录读取兼容；003 起新报告不再写入。 */
  direction?: string
  featurePaths: FeatureTarget[]
  candidates: string[]
  recordedAt: number
}

/** 分析启动时按 sddMode 快照的 SDD 上下文。 */
export interface SddContext {
  schemaVersion: 1
  analysisId: string
  mode: 'auto' | 'off' | 'on'
  enabled: boolean
  hasSpecify: boolean
  baseSha: string
  detectedAt: number
}

/** 用户点击修复后，插件写入的 SDD 写入授权。 */
export interface SddFixGrant {
  schemaVersion: 1
  analysisId: string
  baseSha: string
  targets: FeatureTarget[]
  startedAt: number
}

/** 某个 feature 在本次修复中的 SDD 文档改动。 */
export interface SddChangeFeature {
  path: string
  action: 'modify' | 'create'
  files: string[]
  created: string[]
}

/** 修复收尾校验通过后写入的 SDD 文档改动记录。 */
export interface SddChanges {
  schemaVersion: 1
  analysisId: string
  fixCommit: string
  features: SddChangeFeature[]
  recordedAt: number
}

/** 一次 SDD 改动违规（修复失败原因，展示用）。 */
export interface SddViolation {
  file?: string
  rule: string
  reason: string
}

/** 分析报告接受前的只读工作区证明。 */
export interface AnalysisWorkspaceCheck {
  head: string
  clean: true
  checkedAt: number
}

/** 修复会话的逐条实现说明（不是验证结论）。 */
export interface FixImplementation {
  acId: string
  implementation: string
  evidence?: string
}

/** 修复结束时由插件记录的完整实现说明 + 真实改动。 */
export interface FixReport {
  schemaVersion: 1
  analysisId: string
  fixCommit: string
  recordedAt: number
  implementations: FixImplementation[]
  files: string[]
  deviations: string[]
}

/** 修复会话经工具写入的草稿（收尾前）。 */
export interface FixReportDraft {
  implementations: FixImplementation[]
  recordedAt: number
}

/** 插件实际执行测试命令的记录。 */
export interface TestRun {
  source?: 'joint'
  runId?: string
  configured: boolean
  ran: boolean
  command: string
  status: 'passed' | 'failed' | 'timed_out' | 'error' | 'not_configured' | 'not_run'
  exitCode: number | null
  signal: string | null
  timedOut: boolean
  durationMs: number
  outputSummary: string
  outputTruncated: boolean
  commit: string
  note?: string
}

export type VerificationVerdict = 'verified' | 'partial' | 'failed'
export type CriterionStatus = 'pass' | 'fail' | 'unverified'

/** 逐条验收标准的验证结果。 */
export interface VerificationCriterion {
  id: string
  status: CriterionStatus
  evidence: string
}

/** 插件最终写出的验证结果（verdict 只由插件 computeVerdict 计算）。 */
export interface VerificationResult {
  schemaVersion: 1
  analysisId: string
  fixCommit: string
  sessionId: string | null
  verdict: VerificationVerdict
  criteria: VerificationCriterion[]
  testRun: TestRun
  reason?: string
  startedAt: number
  finishedAt: number
  timedOut?: boolean
  workspaceUnchanged?: boolean
  workspaceViolations?: string[]
  notes?: string
}

/** 验证会话经工具写入的草稿（没有 verdict）。 */
export interface VerificationDraft {
  criteria: VerificationCriterion[]
  notes?: string
  recordedAt: number
}

/** 部分验证的人工确认凭据（绑定 analysisId + fixCommit）。 */
export interface PublishApproval {
  analysisId: string
  fixCommit: string
  confirmedAt: number
}

/** 一条问题的流水线状态。 */
export interface IssuePipeline extends ReviewRecord {
  jointRunId?: string
  environment?: { available: boolean; capabilities: string[] }
  correction?: { status: 'pending' | 'blocked'; reason: string }
  projectConfig?: ProjectAutoFix & { projectId: string }
  clarification?: string
  status: PipelineStatus
  /** 解析出的版本：tag 名或短提交。 */
  ref?: string
  refKind?: 'tag' | 'commit'
  baseBranch?: string
  /** 基准提交（完整 sha），修复提交从它起算。 */
  baseSha?: string
  /** 工作区路径。 */
  worktree?: string
  /** 分析会话 id。 */
  sessionId?: string
  /** 分析结论摘要（由 spec_robot_issue_pipeline 写回）。 */
  summary?: string
  files?: string[]
  steps?: string[]
  error?: string
  startedAt?: number
  finishedAt?: number
  /** 修复分支名，如 fix/issue-5。 */
  fixBranch?: string
  /** 修复会话 id。 */
  fixSessionId?: string
  /** 修复提交的完整 sha 与短 sha。 */
  fixCommit?: string
  fixCommitShort?: string
  /** 修复会话改动的文件列表。 */
  fixFiles?: string[]
  /** 修复会话的结论文本。 */
  fixSummary?: string
  fixStartedAt?: number
  fixFinishedAt?: number
  /** compare 链接或 PR 链接（PR 通道 C / A）。 */
  prUrl?: string
  /** 自动创建的 PR 编号（api 模式）。 */
  prNumber?: number
  /** PR 审核状态（approved / merged 等）。 */
  prState?: string
  prApprovedAt?: number
  publishedAt?: number

  // ── 结构化规格与独立验证（新字段全部可选，旧记录没有它们） ──
  /** 当前分析代次。 */
  analysisId?: string
  /** 一次分析产出的小型规格。 */
  spec?: AnalysisSpec
  /** 一次分析产出的评估/计划。 */
  plan?: AnalysisPlan
  /** 修复完成后的逐条实现说明 + 真实改动/偏差。 */
  fixReport?: FixReport
  /** 修复会话经工具写入的草稿（不展示、不参与门禁）。 */
  fixReportDraft?: FixReportDraft
  /** 插件最终裁决的验证结果。 */
  verification?: VerificationResult
  /** 验证会话经工具写入的草稿（不展示、不参与门禁）。 */
  verificationDraft?: VerificationDraft
  /** 部分验证的人工确认凭据。 */
  publishApproval?: PublishApproval
  /** 各阶段会话绑定的 agent id。 */
  analysisAgentId?: string
  fixAgentId?: string
  verifyAgentId?: string
  /** 验证会话开始时间与会话 id。 */
  verifyStartedAt?: number
  verifySessionId?: string

  // ── SDD 兼容（002，全部可选：旧记录缺省即按无 SDD 处理） ──
  /** 当前分析代次的分析简述。 */
  brief?: AnalysisBrief
  /** 当前分析的 SDD 上下文快照。 */
  sdd?: SddContext
  /** 本次修复的 SDD 写入授权（重试依据）。 */
  sddFix?: SddFixGrant
  /** 本次修复实际产生的 SDD 文档改动（绑定 fixCommit）。 */
  sddChanges?: SddChanges
  /** 最近一次修复的 SDD 违规原因。 */
  sddViolations?: SddViolation[]
  /** 分析报告通过时的只读证明。 */
  analysisWorkspaceCheck?: AnalysisWorkspaceCheck
}

export interface ChannelDiagnostic {
  botId?: string
  botName?: string
  platform: 'qq' | 'wecom' | 'feishu'
  status: string
  startedAt: number
  received: number
  lastReceivedAt: number
  lastType: string
  parsed: number
  parseFailed: number
  filtered: number
  lastFilter: string
  lastFilterAt: number
  processed: number
  lastVerdict: string
  replied: number
  replyFailed: number
  lastReplyAt: number
  lastError: string
  lastErrorAt: number
  lastCode: string
}

export interface ProjectAutoFix {
  enabled: boolean
  repoUrl: string
  localPath: string
  codePath?: string
  layoutVersion?: 2
  baseBranch: string
  deployRef: 'latest-tag' | 'latest-commit' | 'tag-pattern'
  tagPattern: string
  autoAnalyze: 'off' | 'high-bug' | 'all'
  sddMode: 'auto' | 'on' | 'off'
  testCommand: string
  jointTestCommand?: string
  testTimeoutSec: number
  prMode: 'compare-link' | 'api' | 'gh'
}

export interface Project {
  id: string
  name: string
  archived: boolean
  key: string
  description: string
  autoFix: ProjectAutoFix
  layoutSupported?: boolean
  jointTestSupported?: boolean
  ready: boolean
  analysisReady?: boolean
  inherited: boolean
}

export interface BotRoute {
  projectIds: string[]
  defaultProjectId: string | null
  groups: { groupId: string; projectIds: string[] }[]
}

export interface ProjectState {
  projects: Project[]
  botProjects: Record<string, string>
  botRoutes?: Record<string, BotRoute>
  knownGroups?: Record<string, string[]>
  enabled?: boolean
}

export interface Board extends ProjectState {
  jointSupported?: boolean
  rematchSupported?: boolean
  nextId: number
  issues: Issue[]
  channelDiagnostics?: ChannelDiagnostic[]
  wecomStatus?: string
  feishuStatus?: string
  storePath?: string
  /** Host 报告的流水线可用性，面板据此决定是否显示「分析」按钮。 */
  autofix?: { enabled: boolean; ready: boolean }
}
