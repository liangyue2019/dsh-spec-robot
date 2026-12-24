import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Alert, Button, Card, Empty, Image, Segmented, Space, Spin, Tag } from 'antd'
import { SettingOutlined } from '@ant-design/icons'
import SettingsDrawer from './SettingsDrawer'
import {
  briefFeatures,
  panelActions,
  pipelineStatusLabel,
  sddChangesForDisplay,
  verificationVerdictLabel,
} from './pipelineView'
import type {
  AnalysisPlan,
  AnalysisSpec,
  Board,
  ClientContext,
  FixReport,
  Issue,
  IssueKind,
  IssuePipeline,
  IssueSeverity,
  IssueStatus,
  VerificationResult,
} from './types'

const ISSUE_ROUTE = '/qq-bot/issues'
const REFRESH_MS = 15_000

/** 手写样式用的基础色（不引入 antd 的 Typography / Card）。 */
const INK = '#1f2329'
const INK_SECONDARY = '#8c8c8c'
const INK_TERTIARY = '#a6a6a6'
const BORDER = '#f0f0f0'
const CARD_BG = '#ffffff'

const KIND_META: Record<IssueKind, { label: string; color: string }> = {
  bug: { label: 'BUG', color: 'red' },
  optimization: { label: '优化建议', color: 'blue' },
  question: { label: '疑问', color: 'default' },
  other: { label: '其他', color: 'default' },
}

const SEVERITY_META: Record<IssueSeverity, { label: string; color: string }> = {
  high: { label: '优先级高', color: 'red' },
  medium: { label: '优先级中', color: 'orange' },
  low: { label: '优先级低', color: 'default' },
}

const STATUS_META: Record<IssueStatus, { label: string; color: string }> = {
  open: { label: '待处理', color: 'gold' },
  doing: { label: '处理中', color: 'blue' },
  review: { label: '待审核', color: 'purple' },
  done: { label: '已完成', color: 'green' },
}

const FILTERS = ['all', 'open', 'doing', 'review', 'done'] as const
type Filter = (typeof FILTERS)[number]

/** 流水线阶段的中文名与颜色。 */
const PIPELINE_META: Record<string, { label: string; color: string }> = {
  preparing: { label: '准备中', color: 'blue' },
  analyzing: { label: '分析中', color: 'processing' },
  analyzed: { label: '已分析', color: 'green' },
  failed: { label: '分析失败', color: 'red' },
  fixing: { label: '修复中', color: 'processing' },
  fixed: { label: '已修复（待推送）', color: 'gold' },
  fix_failed: { label: '修复失败', color: 'red' },
  verifying: { label: '验证中', color: 'processing' },
  verified: { label: '已验证', color: 'green' },
  verify_partial: { label: '部分验证', color: 'gold' },
  verify_failed: { label: '验证失败', color: 'red' },
  pr_ready: { label: '已生成 PR 链接', color: 'green' },
}

const CRITERION_STATUS_META: Record<string, { label: string; color: string }> = {
  pass: { label: '通过', color: 'green' },
  fail: { label: '失败', color: 'red' },
  unverified: { label: '未验证', color: 'gold' },
}

/** 次要文字。 */
function Muted({ children, size = 12 }: { children: React.ReactNode; size?: number }) {
  return <span style={{ color: INK_SECONDARY, fontSize: size }}>{children}</span>
}

/** 规格区块：期望行为、可逐条核对的 AC、非目标、假设、待确认问题。 */
function SpecBlock({ spec }: { spec: AnalysisSpec }) {
  const acceptance = Array.isArray(spec.acceptanceCriteria) ? spec.acceptanceCriteria : []
  const nonGoals = Array.isArray(spec.nonGoals) ? spec.nonGoals : []
  const assumptions = Array.isArray(spec.assumptions) ? spec.assumptions : []
  const openQuestions = Array.isArray(spec.openQuestions) ? spec.openQuestions : []
  return (
    <div style={{ marginTop: 8, borderTop: `1px dashed ${BORDER}`, paddingTop: 6 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: INK }}>规格</div>
      <div style={{ fontSize: 12, lineHeight: 1.6, color: INK, marginTop: 2 }}>
        <b>期望行为：</b>{String(spec.desiredBehavior ?? '')}
      </div>
      <div style={{ fontSize: 12, lineHeight: 1.6, marginTop: 4 }}><b>验收标准：</b></div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        {acceptance.map((ac) => (
          <div key={ac.id} style={{ fontSize: 12, lineHeight: 1.55, color: INK }}>
            <Tag color="blue" style={{ marginInlineEnd: 4 }}>{ac.id}</Tag>
            {ac.text}
            <Tag color={ac.verifyBy === 'manual' ? 'gold' : 'default'} style={{ marginInlineStart: 4 }}>
              {ac.verifyBy === 'manual' ? '人工检查' : '自动测试'}
            </Tag>
          </div>
        ))}
      </div>
      {nonGoals.length > 0 ? (
        <div style={{ fontSize: 12, lineHeight: 1.6, marginTop: 4 }}><b>非目标：</b>{nonGoals.join('；')}</div>
      ) : null}
      {assumptions.length > 0 ? (
        <div style={{ fontSize: 12, lineHeight: 1.6 }}><b>假设：</b>{assumptions.join('；')}</div>
      ) : null}
      {openQuestions.length > 0 ? (
        <Alert
          style={{ marginTop: 6 }}
          type="warning"
          showIcon
          message="待确认问题（点击修复即按已记录假设继续）"
          description={(
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {openQuestions.map((question, index) => <li key={index}>{question}</li>)}
            </ul>
          )}
        />
      ) : null}
    </div>
  )
}

/** 计划区块：根因、代码依据、改动范围、逐条验证计划与风险。 */
function PlanBlock({ plan }: { plan: AnalysisPlan }) {
  const evidence = Array.isArray(plan.codeEvidence) ? plan.codeEvidence : []
  const scope = Array.isArray(plan.changeScope) ? plan.changeScope : []
  const verificationPlan = Array.isArray(plan.verificationPlan) ? plan.verificationPlan : []
  const risks = Array.isArray(plan.risks) ? plan.risks : []
  return (
    <div style={{ marginTop: 8, borderTop: `1px dashed ${BORDER}`, paddingTop: 6 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: INK }}>计划</div>
      <div style={{ fontSize: 12, lineHeight: 1.6, marginTop: 2 }}><b>根因：</b>{String(plan.rootCause ?? '')}</div>
      <div style={{ fontSize: 12, lineHeight: 1.6, marginTop: 2 }}><b>代码依据：</b></div>
      {evidence.map((item, index) => (
        <div key={index} style={{ fontSize: 11, color: INK_SECONDARY, lineHeight: 1.5 }}>
          {item.file}{item.line ? `:${item.line}` : ''}{item.note ? ` — ${item.note}` : ''}
        </div>
      ))}
      <div style={{ fontSize: 12, lineHeight: 1.6, marginTop: 2 }}>
        <b>计划改动范围：</b>{scope.length > 0 ? scope.join('、') : '（未填写）'}
      </div>
      <div style={{ fontSize: 12, lineHeight: 1.6 }}><b>逐条验证计划：</b></div>
      {verificationPlan.map((item, index) => (
        <div key={`${item.acId}-${index}`} style={{ fontSize: 11, color: INK_SECONDARY, lineHeight: 1.5 }}>
          {item.acId}：{item.how}
        </div>
      ))}
      {risks.length > 0 ? (
        <div style={{ fontSize: 12, lineHeight: 1.6, marginTop: 2 }}><b>风险：</b>{risks.join('；')}</div>
      ) : null}
    </div>
  )
}

/** 修复实现说明：逐条 AC 做法、真实改动文件与偏差。 */
function FixReportBlock({ report }: { report: FixReport }) {
  const implementations = Array.isArray(report.implementations) ? report.implementations : []
  const files = Array.isArray(report.files) ? report.files : []
  const deviations = Array.isArray(report.deviations) ? report.deviations : []
  return (
    <div style={{ marginTop: 8, borderTop: `1px dashed ${BORDER}`, paddingTop: 6 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: INK }}>修复实现说明</div>
      {implementations.map((item) => (
        <div key={item.acId} style={{ fontSize: 12, lineHeight: 1.55 }}>
          <Tag color="blue" style={{ marginInlineEnd: 4 }}>{item.acId}</Tag>
          {item.implementation}
          {item.evidence ? <Muted> · 证据：{item.evidence}</Muted> : null}
        </div>
      ))}
      <div style={{ fontSize: 11, color: INK_SECONDARY, marginTop: 4, wordBreak: 'break-all' }}>
        实际改动文件：{files.length > 0 ? files.join('、') : '（无）'}
      </div>
      {deviations.length > 0 ? (
        <Alert
          style={{ marginTop: 4 }}
          type="warning"
          showIcon
          message="偏差文件（超出计划范围）"
          description={<span style={{ color: '#c53030', wordBreak: 'break-all' }}>{deviations.join('、')}</span>}
        />
      ) : (
        <div style={{ fontSize: 11, color: INK_TERTIARY }}>偏差文件：无</div>
      )}
    </div>
  )
}

/** 验证结果：总体结论、逐条状态/证据、测试命令与工作区违规。 */
function VerificationBlock({ verification }: { verification: VerificationResult }) {
  const criteria = Array.isArray(verification.criteria) ? verification.criteria : []
  const testRun = verification.testRun
  const violations = Array.isArray(verification.workspaceViolations) ? verification.workspaceViolations : []
  return (
    <div style={{ marginTop: 8, borderTop: `1px dashed ${BORDER}`, paddingTop: 6 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: INK }}>
        验证结果
        <Tag color={verification.verdict === 'verified' ? 'green' : verification.verdict === 'partial' ? 'gold' : 'red'} style={{ marginInlineStart: 6 }}>
          {verificationVerdictLabel(verification.verdict)}
        </Tag>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginTop: 3 }}>
        {criteria.map((item) => {
          const meta = CRITERION_STATUS_META[item.status]
          return (
            <div key={item.id} style={{ fontSize: 12, lineHeight: 1.55, color: INK }}>
              <Tag color="blue" style={{ marginInlineEnd: 4 }}>{item.id}</Tag>
              <Tag color={meta?.color ?? 'default'} style={{ marginInlineEnd: 4 }}>{meta?.label ?? item.status}</Tag>
              {item.evidence}
            </div>
          )
        })}
      </div>
      {testRun && testRun.configured ? (
        <div style={{ fontSize: 11, color: INK_SECONDARY, marginTop: 5, lineHeight: 1.55 }}>
          <div>测试命令：<code>{testRun.command}</code></div>
          <div>
            结果：{testRun.status}
            {testRun.exitCode !== null && testRun.exitCode !== undefined ? `，退出码 ${testRun.exitCode}` : ''}
            {testRun.signal ? `，信号 ${testRun.signal}` : ''}
            {testRun.timedOut ? '，超时' : ''}
            {`，耗时 ${testRun.durationMs ?? 0}ms`}
            {testRun.outputTruncated ? '（输出已截断）' : ''}
          </div>
          <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-all', maxHeight: 160, overflow: 'auto', margin: '4px 0 0', fontSize: 11 }}>
            {testRun.outputSummary || '（无输出）'}
          </pre>
        </div>
      ) : (
        <div style={{ fontSize: 11, color: INK_SECONDARY, marginTop: 5 }}>未配置测试命令（未运行测试命令）</div>
      )}
      {verification.reason ? (
        <div style={{ fontSize: 12, lineHeight: 1.5, marginTop: 5, color: '#c53030' }}>原因：{verification.reason}</div>
      ) : null}
      {violations.length > 0 ? (
        <Alert
          style={{ marginTop: 5 }}
          type="warning"
          showIcon
          message="验证会话修改了工作区（未提交、已恢复）"
          description={<div style={{ wordBreak: 'break-all' }}>{violations.join('；')}</div>}
        />
      ) : null}
    </div>
  )
}

/** 分析简述：默认可见的分析结果、方向与 feature 路径；候选只展示、不当作授权目标。 */
function BriefBlock({ pipeline }: { pipeline: IssuePipeline }) {
  const brief = briefFeatures(pipeline)
  if (!brief.analysis && !brief.direction && brief.features.length === 0 && brief.candidates.length === 0) return null
  return (
    <div style={{ marginTop: 6, fontSize: 12, lineHeight: 1.6, color: INK }}>
      {brief.analysis ? <div><b>分析结果：</b>{brief.analysis}</div> : null}
      {brief.direction ? <div><b>方向：</b>{brief.direction}</div> : null}
      {brief.features.length > 0 ? (
        <div style={{ marginTop: 2 }}>
          <b>feature 路径：</b>
          {brief.features.map((feature) => (
            <div key={`${feature.action}-${feature.path}`} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Tag color={feature.action === 'create' ? 'green' : 'blue'} style={{ marginInlineEnd: 0 }}>{feature.label}</Tag>
              <code style={{ wordBreak: 'break-all' }}>{feature.path}</code>
            </div>
          ))}
        </div>
      ) : null}
      {brief.candidates.length > 0 ? (
        <div style={{ marginTop: 2 }}>
          <b>候选（未确定，非授权目标）：</b>{brief.candidates.join('、')}
        </div>
      ) : null}
    </div>
  )
}

/** 流水线结论：分析简述默认可见，分析详情可展开；旧 001 记录保持旧摘要展示。 */
function PipelineBlock({ pipeline }: { pipeline: IssuePipeline }) {
  const [open, setOpen] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const meta = PIPELINE_META[pipeline.status] ?? { label: pipelineStatusLabel(pipeline.status), color: 'default' }
  const hasBrief = Boolean(pipeline.brief)
  const analysisText = (pipeline.summary ?? '').trim()
  const fixText = (pipeline.fixSummary ?? '').trim()
  const text = [analysisText, fixText].filter(Boolean).join('\n\n') || (pipeline.error ?? '').trim()
  const limit = 140
  const collapsible = text.length > limit
  const hasFix = Boolean(pipeline.fixBranch || pipeline.fixCommitShort || pipeline.prUrl)
  const sddChanges = sddChangesForDisplay(pipeline)
  const sddViolations = Array.isArray(pipeline.sddViolations) ? pipeline.sddViolations : []
  return (
    <div style={{ border: `1px solid ${BORDER}`, borderRadius: 6, padding: '8px 10px', background: '#fafbfc' }}>
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        {meta ? <Tag color={meta.color} style={{ marginInlineEnd: 0 }}>{meta.label}</Tag> : null}
        {pipeline.ref ? <Muted size={11}>版本 {pipeline.ref}</Muted> : null}
        {pipeline.sessionId ? <Muted size={11}>会话 {pipeline.sessionId.slice(0, 14)}…</Muted> : null}
        <span style={{ flex: 1 }} />
        {!hasBrief && collapsible ? (
          <Button
            type="link"
            size="small"
            style={{ padding: 0, height: 'auto', fontSize: 11 }}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? '收起' : '展开分析'}
          </Button>
        ) : null}
      </div>
      {!hasBrief && text.length > 0 ? (
        <div style={{ fontSize: 12, lineHeight: 1.6, marginTop: 6, whiteSpace: 'pre-wrap', color: INK }}>
          {open || !collapsible ? text : `${text.slice(0, limit)}…`}
        </div>
      ) : null}
      {hasBrief && fixText.length > 0 ? (
        <div style={{ fontSize: 12, lineHeight: 1.6, marginTop: 6, whiteSpace: 'pre-wrap', color: INK }}>
          {fixText}
        </div>
      ) : null}
      {pipeline.error && (hasBrief || text !== pipeline.error.trim()) ? (
        <div style={{ fontSize: 12, lineHeight: 1.5, marginTop: 6, color: '#c53030' }}>{pipeline.error}</div>
      ) : null}
      {sddViolations.length > 0 ? (
        <Alert
          style={{ marginTop: 6 }}
          type="error"
          showIcon
          message="SDD 文档校验未通过（未进入验证/发布）"
          description={(
            <div style={{ wordBreak: 'break-all' }}>
              {sddViolations.map((violation, index) => (
                <div key={index}>{violation.file ? `${violation.file}：` : ''}{violation.reason}</div>
              ))}
            </div>
          )}
        />
      ) : null}
      {hasFix ? (
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10, fontSize: 11, color: INK_TERTIARY, marginTop: 6 }}>
          {pipeline.fixBranch ? <span>分支 {pipeline.fixBranch}</span> : null}
          {pipeline.fixCommitShort ? <span>提交 {pipeline.fixCommitShort}</span> : null}
          {Array.isArray(pipeline.fixFiles) && pipeline.fixFiles.length > 0 ? (
            <span>改动 {pipeline.fixFiles.length} 个文件</span>
          ) : null}
          {pipeline.prUrl ? (
            <a href={pipeline.prUrl} target="_blank" rel="noreferrer">
              {pipeline.prNumber ? `打开 PR #${pipeline.prNumber}` : '打开 PR 创建页'}
            </a>
          ) : null}
        </div>
      ) : null}
      {hasBrief ? (
        <>
          <BriefBlock pipeline={pipeline} />
          <div style={{ marginTop: 4 }}>
            <Button
              type="link"
              size="small"
              style={{ padding: 0, height: 'auto', fontSize: 11 }}
              onClick={() => setDetailsOpen((value) => !value)}
            >
              {detailsOpen ? '收起分析详情' : '展开分析详情'}
            </Button>
          </div>
          {detailsOpen ? (
            <div>
              {analysisText.length > 0 ? (
                <div style={{ fontSize: 12, lineHeight: 1.6, marginTop: 4, whiteSpace: 'pre-wrap', color: INK }}>
                  <b>分析详情：</b>{analysisText}
                </div>
              ) : null}
              {Array.isArray(pipeline.files) && pipeline.files.length > 0 ? (
                <div style={{ fontSize: 11, color: INK_TERTIARY, marginTop: 6 }}>
                  相关文件：{pipeline.files.join('、')}
                </div>
              ) : null}
              {Array.isArray(pipeline.steps) && pipeline.steps.length > 0 ? (
                <div style={{ fontSize: 11, color: INK_TERTIARY, marginTop: 4 }}>
                  步骤：{pipeline.steps.join('；')}
                </div>
              ) : null}
              {pipeline.spec ? <SpecBlock spec={pipeline.spec} /> : null}
              {pipeline.plan ? <PlanBlock plan={pipeline.plan} /> : null}
            </div>
          ) : null}
        </>
      ) : (
        <>
          {open && Array.isArray(pipeline.files) && pipeline.files.length > 0 ? (
            <div style={{ fontSize: 11, color: INK_TERTIARY, marginTop: 6 }}>
              相关文件：{pipeline.files.join('、')}
            </div>
          ) : null}
          {open && Array.isArray(pipeline.steps) && pipeline.steps.length > 0 ? (
            <div style={{ fontSize: 11, color: INK_TERTIARY, marginTop: 6 }}>
              步骤：{pipeline.steps.join('；')}
            </div>
          ) : null}
          {pipeline.spec ? <SpecBlock spec={pipeline.spec} /> : null}
          {pipeline.plan ? <PlanBlock plan={pipeline.plan} /> : null}
        </>
      )}
      {sddChanges.length > 0 ? (
        <div style={{ marginTop: 8, borderTop: `1px dashed ${BORDER}`, paddingTop: 6 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: INK }}>SDD 文档变更</div>
          {sddChanges.map((feature) => (
            <div key={`${feature.action}-${feature.path}`} style={{ fontSize: 12, lineHeight: 1.55, marginTop: 3 }}>
              <Tag color={feature.action === 'create' ? 'green' : 'blue'} style={{ marginInlineEnd: 4 }}>{feature.label}</Tag>
              <code style={{ wordBreak: 'break-all' }}>{feature.path}</code>
              <div style={{ fontSize: 11, color: INK_SECONDARY, wordBreak: 'break-all' }}>
                {feature.files.length > 0 ? feature.files.join('、') : '（无文档文件）'}
              </div>
            </div>
          ))}
        </div>
      ) : null}
      {pipeline.status === 'verifying' && !pipeline.verification ? (
        <div style={{ fontSize: 12, lineHeight: 1.6, marginTop: 6, color: '#1677ff' }}>
          验证中：独立验证会话正在核对规格、计划与测试结果，修复和发布入口暂不可用。
        </div>
      ) : null}
      {pipeline.fixReport ? <FixReportBlock report={pipeline.fixReport} /> : null}
      {pipeline.verification ? <VerificationBlock verification={pipeline.verification} /> : null}
    </div>
  )
}

/** 一条问题：antd Card。 */
function IssueCard({ issue, autofixReady, busyKind, onAnalyze, onFix, onPublish, onPublishConfirm }: {
  issue: Issue
  autofixReady: boolean
  busyKind: 'analyze' | 'fix' | 'publish' | 'publish-confirm' | null
  onAnalyze: (id: number) => void
  onFix: (id: number) => void
  onPublish: (id: number) => void
  onPublishConfirm: (id: number) => void
}) {
  const kind = KIND_META[issue.kind] ?? KIND_META.other
  const status = STATUS_META[issue.status] ?? STATUS_META.open
  const severity = issue.severity ? SEVERITY_META[issue.severity] : undefined
  const pipeline = issue.pipeline
  const media = Array.isArray(issue.media) ? issue.media : []
  // 按钮显隐严格按 pipelineView.panelActions（Host 端仍会再次守门）。
  const actions = panelActions(pipeline, autofixReady)
  const canAnalyze = actions.analyze
  const canFix = actions.fix
  const canPublish = actions.publish && !actions.confirmPartial
  const canConfirmPartial = actions.confirmPartial
  const busy = busyKind !== null
  const analyzeLabel = pipeline && pipeline.status !== 'failed' ? '重新分析' : '分析'

  return (
    <Card
      size="small"
      hoverable
      styles={{ body: { padding: '10px 12px' }, header: { padding: '8px 12px', minHeight: 0 } }}
      title={(
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <Muted>#{issue.id}</Muted>
          <Tag color={kind.color} style={{ marginInlineEnd: 0 }}>{kind.label}</Tag>
          {issue.kind === 'bug' && severity ? (
            <Tag color={severity.color} style={{ marginInlineEnd: 0 }}>{severity.label}</Tag>
          ) : null}
          <Tag color={status.color} style={{ marginInlineEnd: 0 }}>{status.label}</Tag>
          <Muted size={11}>{new Date(issue.createdAt).toLocaleString()}</Muted>
        </div>
      )}
      extra={canAnalyze || canFix || canPublish || canConfirmPartial
        ? (
          <Space size={6}>
            {canAnalyze ? (
              <Button size="small" loading={busyKind === 'analyze'} disabled={busy} onClick={() => onAnalyze(issue.id)}>{analyzeLabel}</Button>
            ) : null}
            {canFix ? (
              <Button size="small" type="primary" loading={busyKind === 'fix'} disabled={busy} onClick={() => onFix(issue.id)}>修复</Button>
            ) : null}
            {canPublish ? (
              <Button size="small" type="primary" loading={busyKind === 'publish'} disabled={busy} onClick={() => onPublish(issue.id)}>提交 PR</Button>
            ) : null}
            {canConfirmPartial ? (
              <Button
                size="small"
                type="primary"
                loading={busyKind === 'publish-confirm'}
                disabled={busy}
                onClick={() => onPublishConfirm(issue.id)}
              >
                确认并发布（部分验证）
              </Button>
            ) : null}
          </Space>
        )
        : null}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: INK, lineHeight: 1.5 }}>
          {issue.title}
        </div>

        {issue.summary ? (
          <div style={{ fontSize: 12, color: INK_SECONDARY, lineHeight: 1.55 }}>{issue.summary}</div>
        ) : null}

        {issue.quote?.text ? (
          <div style={{ borderLeft: `2px solid ${BORDER}`, paddingLeft: 8 }}>
            <Muted>引用：{issue.quote.text.slice(0, 160)}</Muted>
          </div>
        ) : null}

        {media.length > 0 ? (
          <Image.PreviewGroup>
            <Space wrap size={6}>
              {media.map((item) => (
                <Image
                  key={item.file}
                  src={item.url}
                  width={88}
                  height={88}
                  style={{ objectFit: 'cover', borderRadius: 6 }}
                  alt={item.file}
                />
              ))}
            </Space>
          </Image.PreviewGroup>
        ) : null}

        {pipeline ? <PipelineBlock pipeline={pipeline} /> : null}

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 11, color: INK_TERTIARY }}>
          {issue.reporter ? <span>提交者 {issue.reporter}</span> : null}
          {issue.conversation ? <span>{issue.conversation}</span> : null}
        </div>
      </div>
    </Card>
  )
}

/** 面板正文。 */
export default function IssuePanel({ ctx }: { ctx?: ClientContext }) {
  const [board, setBoard] = useState<Board | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [filter, setFilter] = useState<Filter>('all')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [busy, setBusy] = useState<{ id: number; kind: 'analyze' | 'fix' | 'publish' | 'publish-confirm' } | null>(null)

  const load = useCallback(async (keepError = false) => {
    setLoading(true)
    try {
      const response = await fetch(ISSUE_ROUTE, { cache: 'no-store' })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      setBoard((await response.json()) as Board)
      if (!keepError) setError('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let alive = true
    const run = () => { if (alive) void load() }
    run()
    const timer = setInterval(run, REFRESH_MS)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [load])

  const issues = useMemo(() => {
    const all = Array.isArray(board?.issues) ? [...board.issues].reverse() : []
    return filter === 'all' ? all : all.filter((issue) => issue.status === filter)
  }, [board, filter])

  const counts = useMemo(() => {
    const source = Array.isArray(board?.issues) ? board.issues : []
    const result: Record<Filter, number> = { all: source.length, open: 0, doing: 0, review: 0, done: 0 }
    for (const issue of source) result[issue.status] += 1
    return result
  }, [board])

  const segments = FILTERS.map((value) => ({
    value,
    label: `${value === 'all' ? '全部' : STATUS_META[value].label} ${counts[value]}`,
  }))

  /** POST 一个流水线动作，结束后立即刷新面板。 */
  const runAction = useCallback(async (kind: 'analyze' | 'fix' | 'publish' | 'publish-confirm', id: number) => {
    setBusy({ id, kind })
    let actionError = ''
    try {
      const route = kind === 'analyze' ? '/qq-bot/analyze' : kind === 'fix' ? '/qq-bot/fix' : '/qq-bot/publish'
      const response = await fetch(route, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        // 只有「确认并发布（部分验证）」才发送 confirm:true；verified 的重试发布只发 {id}。
        body: JSON.stringify(kind === 'publish-confirm' ? { id, confirm: true } : { id }),
      })
      const result = await response.json() as { ok?: boolean; message?: string; needsConfirm?: boolean }
      if (result.ok !== true) {
        actionError = result.message ?? (result.needsConfirm
          ? '部分验证结果需要显式确认后才能发布'
          : `操作失败（HTTP ${response.status}）`)
      }
    } catch (cause) {
      actionError = cause instanceof Error ? cause.message : String(cause)
    } finally {
      // 动作错误必须在随后的面板刷新成功后仍然可见（load 成功默认会清空 error）。
      setError(actionError)
      setBusy(null)
      void load(actionError.length > 0)
    }
  }, [load])

  const autofixReady = board?.autofix?.ready === true

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', padding: '14px 20px 0' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
        <span style={{ fontSize: 15, fontWeight: 600, color: INK }}>问题面板</span>
        <Muted>共 {counts.all} 条</Muted>
        <span style={{ flex: 1 }} />
        <Button size="small" onClick={() => void load()} loading={loading}>刷新</Button>
        <Button
          size="small"
          type="text"
          icon={<SettingOutlined />}
          title="设置"
          aria-label="设置"
          onClick={() => setSettingsOpen(true)}
        />
      </div>

      <SettingsDrawer ctx={ctx} open={settingsOpen} onClose={() => setSettingsOpen(false)} />

      <Segmented
        options={segments}
        value={filter}
        onChange={(value) => setFilter(value as Filter)}
        style={{ marginBottom: 12 }}
      />

      <div style={{ flex: 1, overflowY: 'auto', paddingBottom: 12 }}>
        {error ? (
          <Alert type="error" showIcon message="出错了" description={error} />
        ) : board === null ? (
          <div style={{ padding: 24, textAlign: 'center' }}><Spin /></div>
        ) : counts.all === 0 ? (
          <Empty
            description={
              <span>
                还没有登记的问题。
                <br />
                在群里 @ 机器人，描述一下现象或建议，就会出现在这里。
              </span>
            }
          />
        ) : issues.length === 0 ? (
          <Empty description={`没有「${filter === 'all' ? '全部' : STATUS_META[filter].label}」状态的问题`} />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {issues.map((issue) => (
              <IssueCard
                key={issue.id}
                issue={issue}
                autofixReady={autofixReady}
                busyKind={busy?.id === issue.id ? busy.kind : null}
                onAnalyze={(id) => { void runAction('analyze', id) }}
                onFix={(id) => { void runAction('fix', id) }}
                onPublish={(id) => { void runAction('publish', id) }}
                onPublishConfirm={(id) => { void runAction('publish-confirm', id) }}
              />
            ))}
          </div>
        )}
      </div>

      <div style={{ padding: '8px 0', borderTop: `1px solid ${BORDER}` }}>
        <span style={{ fontSize: 11, color: INK_TERTIARY, wordBreak: 'break-all' }}>
          {board?.storePath ? `数据：${board.storePath}` : '数据：未就绪'}
        </span>
      </div>
    </div>
  )
}
