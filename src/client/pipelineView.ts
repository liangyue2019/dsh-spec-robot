/**
 * 面板流水线的纯展示逻辑（不依赖 React / antd，Node 离线测试可直接 import）。
 *
 * `panelActions` 严格对应 `contracts/http-routes.md` §5 的按钮门禁表；
 * Host 端的 `startAnalysis/startFix/publishFix` 仍是最终守门。
 */
import type { IssuePipeline } from './types'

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

/** 与 Host `canStartAnalysis` 一致的按钮侧分析门禁。 */
function canAnalyze(pipeline: IssuePipeline | undefined): boolean {
  if (!pipeline) return true
  if (['preparing', 'analyzing', 'fixing', 'verifying'].includes(pipeline.status)) return false
  if (pipeline.prNumber || pipeline.prUrl || pipeline.publishedAt || pipeline.status === 'pr_ready') return false
  return true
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
export function panelActions(pipeline: IssuePipeline | undefined | null, autofixReady: boolean): PanelActions {
  const none: PanelActions = { analyze: false, fix: false, publish: false, confirmPartial: false }
  if (!autofixReady) return none
  if (!pipeline) return { ...none, analyze: true }

  const status = pipeline.status
  if (['preparing', 'analyzing', 'fixing', 'verifying'].includes(status)) return none
  const structured = hasStructuredAnalysis(pipeline)
  const current = verificationIsCurrent(pipeline)
  const published = Boolean(pipeline.prNumber || pipeline.prUrl || pipeline.publishedAt || status === 'pr_ready')

  switch (status) {
    case 'analyzed':
    case 'fix_failed':
      return { analyze: canAnalyze(pipeline), fix: structured, publish: false, confirmPartial: false }
    case 'verify_failed':
      return { analyze: canAnalyze(pipeline), fix: structured, publish: false, confirmPartial: false }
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
        fix: structured && !current,
        publish: false,
        confirmPartial: false,
      }
    case 'pr_ready':
      return none
    default:
      return { analyze: canAnalyze(pipeline), fix: false, publish: false, confirmPartial: false }
  }
}
