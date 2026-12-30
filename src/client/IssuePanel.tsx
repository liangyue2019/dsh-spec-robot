import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Alert, Button, Card, Empty, Image, Segmented, Select, Space, Spin, Tag, theme } from 'antd'
import { Feedback, ReviewDialog, SourceInfo, StaleReview, safeReviewText } from './Review'
import JointPanel from './JointPanel'
import type { ActionKind, ReviewAction } from './pipelineView'
import { SettingOutlined } from '@ant-design/icons'
import SettingsDrawer from './SettingsDrawer'
import AssignProject from './AssignProject'
import ProjectManager from './ProjectManager'
import { panelIssues, panelProjects, showProjectFilter, type Panel } from './panelModel'
import { SpecChangesBlock, SpecChangesDrawer } from './SpecChanges'
import {
  actionBody,
  assignmentOptions,
  briefSummary,
  confidenceLabel,
  filterBoard,
  issueReady,
  jointBody,
  jointView,
  UNASSIGNED,
  sourceLabel,
  sourceOptions,
  panelActions,
  readyProjects,
  rematchBlock,
  reviewItems,
  verificationIsCurrent,
  pipelineStatusLabel,
  specChangesForDisplay,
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

const ISSUE_ROUTE = '/dsh-spec-robot/issues'
const REFRESH_MS = 15_000

const INK = 'var(--spec-robot-text)'
const INK_SECONDARY = 'var(--spec-robot-secondary)'
const INK_TERTIARY = INK_SECONDARY
const BORDER = 'var(--spec-robot-border)'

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
function SpecBlock({ spec, verification }: { spec: AnalysisSpec; verification?: VerificationResult }) {
  const acceptance = Array.isArray(spec.acceptanceCriteria) ? spec.acceptanceCriteria : []
  const nonGoals = Array.isArray(spec.nonGoals) ? spec.nonGoals : []
  const assumptions = Array.isArray(spec.assumptions) ? spec.assumptions : []
  const results = new Map((verification?.criteria ?? []).map(item => [item.id, item.status]))
  return (
    <div style={{ marginTop: 8, borderTop: `1px dashed ${BORDER}`, paddingTop: 6 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: INK }}>规格</div>
      <div style={{ fontSize: 12, lineHeight: 1.6, color: INK, marginTop: 2 }}>
        <b>期望行为：</b>{String(spec.desiredBehavior ?? '')}
      </div>
      <div style={{ fontSize: 12, lineHeight: 1.6, marginTop: 4 }}><b>验收标准：</b></div>
      <div style={{ containerType: 'inline-size' }}>
        {acceptance.map(ac => {
          const status = CRITERION_STATUS_META[results.get(ac.id) ?? '']
          return <div className="spec-robot-ac-row" key={ac.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 4.6em) minmax(0, 1fr) max-content', gap: '4px 10px', alignItems: 'start', fontSize: 13, margin: '8px 0' }}>
            <Tag color="blue" style={{ margin: 0, whiteSpace: 'normal', justifySelf: 'start' }}>{ac.id}</Tag>
            <span className="spec-robot-ac-text">{ac.text}</span>
            <div style={{ display: 'grid', gridColumn: 3, gridRow: 1, gap: 3 }}>
              <Tag color={ac.verifyBy === 'manual' ? 'gold' : 'default'} style={{ margin: 0 }}>
                {ac.verifyBy === 'manual' ? '人工检查' : '自动测试'}
              </Tag>
              {status && <Tag color={status.color} style={{ margin: 0 }}>{status.label}</Tag>}
            </div>
          </div>
        })}
      </div>
      {nonGoals.length > 0 ? (
        <div style={{ fontSize: 12, lineHeight: 1.6, marginTop: 4 }}><b>非目标：</b>{nonGoals.join('；')}</div>
      ) : null}
      {assumptions.length > 0 ? (
        <div style={{ fontSize: 12, lineHeight: 1.6 }}><b>假设：</b>{assumptions.join('；')}</div>
      ) : null}
      {reviewItems(spec.openQuestions).length > 0 && <div>分析时待确认：{reviewItems(spec.openQuestions).join('；')}</div>}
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
      {evidence.length > 0 && <details>
        <summary style={{ cursor: 'pointer' }}>代码依据（{evidence.length}）</summary>
        <ul>{evidence.map((item, index) => (
          <li key={index}><code>{item.file}{item.line ? `:${item.line}` : ''}</code>{item.note ? ` — ${item.note}` : ''}</li>
        ))}</ul>
      </details>}
      <div style={{ fontSize: 12, lineHeight: 1.6, marginTop: 2 }}>
        <b>计划改动范围：</b>{scope.length > 0 ? scope.join('、') : '（未填写）'}
      </div>
      <div style={{ fontSize: 12, lineHeight: 1.6 }}><b>逐条验证计划：</b></div>
      {verificationPlan.map((item, index) => (
        <div key={`${item.acId}-${index}`} style={{ fontSize: 13, lineHeight: 1.6 }}>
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
          <div>{testRun.source === 'joint' ? '测试来源：联合环境测试' : <>测试命令：<code>{safeReviewText(testRun.command)}</code></>}</div>
          <div>
            结果：{testRun.status}
            {testRun.exitCode !== null && testRun.exitCode !== undefined ? `，退出码 ${testRun.exitCode}` : ''}
            {testRun.signal ? `，信号 ${testRun.signal}` : ''}
            {testRun.timedOut ? '，超时' : ''}
            {`，耗时 ${testRun.durationMs ?? 0}ms`}
            {testRun.outputTruncated ? '（输出已截断）' : ''}
          </div>
          <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-all', maxHeight: 160, overflow: 'auto', margin: '4px 0 0', fontSize: 11 }}>
            {safeReviewText(testRun.outputSummary) || '（无输出）'}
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

/** 分析简述：卡片默认只显示一句结论（≤300 字）；详情/feature 路径/候选不在这里出现。 */
function BriefBlock({ pipeline }: { pipeline: IssuePipeline }) {
  const brief = briefSummary(pipeline)
  if (!brief.summary) return null
  return (
    <div style={{ marginTop: 6, fontSize: 12, lineHeight: 1.6, color: INK }}>
      <div style={{ whiteSpace: 'pre-wrap' }}><b>简述：</b>{brief.summary}</div>
    </div>
  )
}

/** 流水线结论：简述/分析详情/修复与验证详情三层；旧 001 记录也走同一紧凑布局。 */
function PipelineBlock({ pipeline, children, joint }: { pipeline: IssuePipeline; children?: React.ReactNode; joint?: boolean }) {
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [specOpen, setSpecOpen] = useState(false)
  const [fixOpen, setFixOpen] = useState(false)
  const detailsRegionId = useId()
  const fixRegionId = useId()
  const meta = pipeline.correction?.status === 'pending' ? { label: '核对归属中', color: 'processing' }
    : joint && pipeline.status === 'fixed' ? { label: '已修复，等待联合验证', color: 'gold' }
    : PIPELINE_META[pipeline.status] ?? { label: pipelineStatusLabel(pipeline.status), color: 'default' }
  const hasBrief = Boolean(pipeline.brief)
  const analysisText = (pipeline.summary ?? '').trim()
  const fixText = (pipeline.fixSummary ?? '').trim()
  const hasFix = Boolean(pipeline.fixBranch || pipeline.fixCommitShort || pipeline.prUrl)
  const specChanges = specChangesForDisplay(pipeline)
  const sddViolations = Array.isArray(pipeline.sddViolations) ? pipeline.sddViolations : []
  const hasAnalysisDetails = hasBrief || analysisText.length > 0
    || (Array.isArray(pipeline.files) && pipeline.files.length > 0)
    || (Array.isArray(pipeline.steps) && pipeline.steps.length > 0)
    || Boolean(pipeline.spec)
    || Boolean(pipeline.plan)
    || specChanges.hasChanges
  const hasFixDetails = fixText.length > 0 || Boolean(pipeline.fixReport) || Boolean(pipeline.verification)
  // 刷新后若「Spec 改动」数据失效（如重新分析），必须复位抽屉开关：否则下次数据恢复时
  // 会在没有点击的情况下自动弹出。只复位本地开关，不动用户展开的分析详情。
  useEffect(() => {
    if (!specChanges.hasChanges) setSpecOpen(false)
  }, [specChanges.hasChanges])
  // 修复/验证内容消失时复位折叠开关，避免之后新数据出现时未经点击自动展开。
  useEffect(() => {
    if (!hasFixDetails) setFixOpen(false)
  }, [hasFixDetails])
  return (
    <div style={{ border: `1px solid ${BORDER}`, borderRadius: 6, padding: '10px 12px', background: 'var(--spec-robot-subtle)', fontSize: 13 }}>
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        {meta ? <Tag color={meta.color} style={{ marginInlineEnd: 0 }}>{meta.label}</Tag> : null}
        {pipeline.ref ? <Muted size={11}>版本 {pipeline.ref}</Muted> : null}
        {pipeline.sdd && <Tag color={pipeline.sdd.enabled ? 'cyan' : 'default'}>
          {pipeline.sdd.enabled ? (pipeline.sdd.mode === 'auto' ? 'SDD 自动启用' : 'SDD 已启用') : 'SDD 未启用'}
        </Tag>}
        <span style={{ flex: 1 }} />
      </div>
      <BriefBlock pipeline={pipeline} />
      {children}
      {hasAnalysisDetails ? (
        <>
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginTop: 4 }}>
            <Button
              type="link"
              size="small"
              style={{ padding: 0, height: 'auto', fontSize: 11 }}
              aria-expanded={detailsOpen}
              aria-controls={detailsRegionId}
              onClick={() => setDetailsOpen((value) => !value)}
            >
              {detailsOpen ? '收起分析详情' : '展开分析详情'}
            </Button>
            {specChanges.hasChanges ? (
              <Button
                type="link"
                size="small"
                style={{ padding: 0, height: 'auto', fontSize: 11 }}
                onClick={() => setSpecOpen(true)}
              >
                {`Spec 改动（${specChanges.changeCount}）`}
              </Button>
            ) : null}
          </div>
          {/* aria-controls 引用的区域在折叠时也必须存在；用 hidden 隐藏，内容仍只在展开时渲染。 */}
          <div id={detailsRegionId} hidden={!detailsOpen}>
            {detailsOpen ? (
              <>
                {pipeline.clarification && <div style={{ whiteSpace: 'pre-wrap' }}><b>本次补充：</b>{pipeline.clarification}</div>}
                {analysisText.length > 0 ? (
                  <div style={{ fontSize: 13, lineHeight: 1.7, marginBlock: 8, whiteSpace: 'pre-wrap', color: INK }}>
                    <b>分析详情：</b>
                    {analysisText.split(/(?<=[。！？])(?=高置信度|中置信度|低置信度|建议|可排除|无法排除)/u).map((line, i) => <div key={i}>{line}</div>)}
                  </div>
                ) : null}
                {Array.isArray(pipeline.files) && pipeline.files.length > 0 ? (
                  <details><summary style={{ cursor: 'pointer' }}>相关文件：{pipeline.files.length}</summary>
                    <ul>{pipeline.files.map((file, i) => <li key={i}><code>{file}</code></li>)}</ul>
                  </details>
                ) : null}
                {Array.isArray(pipeline.steps) && pipeline.steps.length > 0 ? (
                  <details><summary style={{ cursor: 'pointer' }}>复现与验证步骤：{pipeline.steps.length}</summary>
                    <ol>{pipeline.steps.map((step, i) => <li key={i}>{step}</li>)}</ol>
                  </details>
                ) : null}
                {pipeline.spec ? <SpecBlock spec={pipeline.spec} verification={verificationIsCurrent(pipeline) ? pipeline.verification : undefined} /> : null}
                {pipeline.plan ? <details><summary style={{ cursor: 'pointer' }}>实现计划与风险</summary><PlanBlock plan={pipeline.plan} /></details> : null}
                {specChanges.hasChanges ? <SpecChangesBlock changes={specChanges} pipeline={pipeline} /> : null}
              </>
            ) : null}
          </div>
        </>
      ) : null}
      {pipeline.error ? (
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
      {pipeline.status === 'verifying' && !pipeline.verification ? (
        <div style={{ fontSize: 12, lineHeight: 1.6, marginTop: 6, color: '#1677ff' }}>
          验证中：独立验证会话正在核对规格、计划与测试结果，修复和发布入口暂不可用。
        </div>
      ) : null}
      {hasFixDetails ? (
        <div style={{ marginTop: 4 }}>
          <Button
            type="link"
            size="small"
            style={{ padding: 0, height: 'auto', fontSize: 11 }}
            aria-expanded={fixOpen}
            aria-controls={fixRegionId}
            onClick={() => setFixOpen((value) => !value)}
          >
            {fixOpen ? '收起修复与验证详情' : '展开修复与验证详情'}
          </Button>
        </div>
      ) : null}
      {hasFixDetails ? (
        <div id={fixRegionId} hidden={!fixOpen}>
          {fixOpen ? (
            <>
              {fixText.length > 0 ? (
                <div style={{ fontSize: 12, lineHeight: 1.6, marginTop: 6, whiteSpace: 'pre-wrap', color: INK }}>
                  {fixText}
                </div>
              ) : null}
              {pipeline.fixReport ? <FixReportBlock report={pipeline.fixReport} /> : null}
              {pipeline.verification ? <VerificationBlock verification={pipeline.verification} /> : null}
            </>
          ) : null}
        </div>
      ) : null}
      <SpecChangesDrawer
        pipeline={pipeline}
        open={specOpen && specChanges.hasChanges}
        onClose={() => setSpecOpen(false)}
        changes={specChanges}
      />
    </div>
  )
}

function RoutingInfo({ issue, block, loading, onRematch }: {
  issue: Issue; block: string; loading: boolean; onRematch: () => void
}) {
  const d = issue.routingDiagnostic
  const outcome = d && ({ matched: '智能匹配成功', direct: '规则直接归属', fallback: '默认项目兜底',
    pending: '当时未匹配', unchanged: '保留原归属' })[d.outcome]
  return <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'baseline' }}>
    <details style={{ flex: '1 1 210px', fontSize: 12, color: INK_SECONDARY, lineHeight: 1.7 }}>
      <summary style={{ cursor: 'pointer' }}>{issue.correction ? '纠偏前的匹配诊断' : '匹配诊断'} · {outcome || '暂无记录'}</summary>
      {!d ? '此问题未保存匹配诊断，无法还原当时的判断。' : <>
        <div>{d.reason}</div>
        <div>{new Date(d.at).toLocaleString()} · {d.manual ? '手动重新识别' : '收件时判断'} · {d.attempted ? '已尝试智能匹配' : '未调用模型'} · {d.elapsedMs} 毫秒</div>
        {!!d.candidates?.length && <div>候选项目（模型置信度不代表准确率）：</div>}
        {d.candidates?.map(candidate => {
          const score = confidenceLabel(candidate.confidence)
          return <div key={candidate.projectId}><b>{candidate.name}</b>{score && ` · ${score}`}{candidate.assignment && `：${candidate.assignment}`}</div>
        })}
      </>}
      {block && !loading && <div>无法重新识别：{block}</div>}
    </details>
    <Button size="small" title={block || '按当前机器人及群范围重新判断整条问题的归属'}
      aria-label={`重新识别问题 #${issue.id} 的项目归属`} loading={loading} disabled={!!block || loading} onClick={onRematch}>重新识别</Button>
  </div>
}

/** 一条问题只展示一次编号、原始反馈和附件。 */
function IssueCard({ issue, label, buttons, children }: {
  issue: Issue; label: string; buttons?: React.ReactNode; children: React.ReactNode
}) {
  const kind = KIND_META[issue.kind] ?? KIND_META.other
  const status = STATUS_META[issue.status] ?? STATUS_META.open
  const severity = issue.severity ? SEVERITY_META[issue.severity] : undefined
  const media = Array.isArray(issue.media) ? issue.media : []
  return <Card size="small" hoverable
    styles={{ body: { padding: '10px 12px' }, header: { padding: '8px 12px', minHeight: 0 } }}
    title={<div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
      <strong style={{ color: 'var(--spec-robot-number)', fontWeight: 700 }}>#{issue.id}</strong>
      <Tag color={issue.projectId === null ? 'orange' : 'geekblue'} style={{ maxWidth: '100%', whiteSpace: 'normal', overflowWrap: 'anywhere' }}>{label}</Tag>
      {issue.routingSource === 'description' && <Tag color="purple">智能归属</Tag>}
      <Tag style={{ maxWidth: '100%', whiteSpace: 'normal', overflowWrap: 'anywhere' }}>{sourceLabel(issue)}</Tag>
      <Tag color={kind.color} style={{ marginInlineEnd: 0 }}>{kind.label}</Tag>
      {issue.kind === 'bug' && severity && <Tag color={severity.color} style={{ marginInlineEnd: 0 }}>{severity.label}</Tag>}
      <Tag color={status.color} style={{ marginInlineEnd: 0 }}>{status.label}</Tag>
      <Muted size={11}>{new Date(issue.createdAt).toLocaleString()}</Muted>
    </div>}
    extra={buttons}
  >
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, overflowWrap: 'anywhere' }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: INK, lineHeight: 1.5 }}>{issue.title}</div>
      <Feedback issue={issue} />
      {issue.quote?.text && <div style={{ borderLeft: `2px solid ${BORDER}`, paddingLeft: 8 }}>
        <Muted>引用：{issue.quote.text.slice(0, 160)}</Muted>
      </div>}
      {media.length > 0 && <Image.PreviewGroup>
        <Space wrap size={6}>
          {media.map(item => <Image key={item.file} src={item.url} width={88} height={88}
            style={{ objectFit: 'cover', borderRadius: 6 }} alt={item.file} />)}
        </Space>
      </Image.PreviewGroup>}
      {issue.correction && <Alert type="info" role="status" showIcon message="归属纠偏：已补充协作项目"
        description={<><div>{issue.correction.reason}</div>
          {issue.correction.sessionId && <Muted size={12}>原分析会话：{issue.correction.sessionId}</Muted>}</>} />}
      {!issue.correction && issue.routingSource === 'description' && !issue.pipeline && !issue.tasks?.some(task => task.pipeline) &&
        <Muted>智能归属不会自动启动代码分析。请先核对项目与分工，再手动分析。</Muted>}
      {children}
      <SourceInfo issue={issue} />
    </div>
  </Card>
}

function TaskContent({ issue, nested, projectName, assignment, routing, rematching, autofixReady, analysisReady, analysisHint, busyKind, actionError, onAnalyze, onReview, onPublish, onPublishConfirm }: {
  issue: Issue
  nested: boolean
  projectName: string
  assignment?: React.ReactNode
  routing?: React.ReactNode
  rematching: boolean
  autofixReady: boolean
  analysisReady: boolean
  analysisHint?: string
  busyKind: ActionKind | null
  actionError?: string
  onAnalyze: (id: number) => void
  onReview: (action: ReviewAction) => Promise<string>
  onPublish: (id: number) => void
  onPublishConfirm: (id: number) => void
}) {
  const status = STATUS_META[issue.status] ?? STATUS_META.open
  const pipeline = issue.pipeline
  // 按钮显隐严格按 pipelineView.panelActions（Host 端仍会再次守门）。
  const actions = panelActions(pipeline, autofixReady, analysisReady)
  const canAnalyze = actions.analyze
  const canFix = actions.fix
  const [reviewing, setReviewing] = useState<string>()
  const reviewKey = JSON.stringify([issue.id, issue.projectId, issue.status, pipeline?.status, pipeline?.analysisId, pipeline?.reviewVersion])
  const [reviewError, setReviewError] = useState('')
  const questions = reviewItems(pipeline?.spec?.openQuestions)
  const needsReview = canFix && questions.length > 0
  const requestFix = () => {
    if (!canFix || !pipeline) return
    setReviewError('')
    setReviewing(reviewKey)
  }
  const canPublish = actions.publish && !actions.confirmPartial
  const canConfirmPartial = actions.confirmPartial
  const busy = busyKind !== null || rematching
  const analyzeLabel = pipeline && (pipeline.status !== 'failed' || pipeline.correction) ? '重新分析' : '分析'

  const buttons = canAnalyze || canFix || canPublish || canConfirmPartial
        ? (
          <Space size={6}>
            {canAnalyze ? (
              <Button size="small" loading={busyKind === 'analyze'} disabled={busy} onClick={() => onAnalyze(issue.id)}>{analyzeLabel}</Button>
            ) : null}
            {canFix ? (
              <Button size="small" type="primary" loading={busyKind === 'fix'} disabled={busy} onClick={requestFix}>确认方案</Button>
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
        : null
  const content = <>
        {routing}
        {issue.assignment && <div style={{ whiteSpace: 'pre-line' }}><b>项目分工：</b>{issue.assignment}</div>}
        {actionError && <Alert type="error" role="alert" showIcon message={actionError} />}
        {pipeline?.correction && <Alert type={pipeline.correction.status === 'blocked' ? 'warning' : 'info'} role="status" showIcon
          message={pipeline.correction.status === 'blocked' ? '项目归属待核实，暂不能单独修复' : '正在核对项目归属，请等待分析结束'}
          description={<><div>{pipeline.correction.reason}</div>
            {pipeline.correction.status === 'blocked' && canAnalyze && <div>核对项目说明和机器人路由后，可重新分析。</div>}</>} />}
        {analysisHint && (!pipeline || pipeline.status === 'failed' || pipeline.correction) && <Muted size={12}>{analysisHint}</Muted>}
        {canAnalyze && !autofixReady && <Muted size={12}>仅手动只读分析。需要修复时，请在项目管理中启用项目自动修复。</Muted>}
        {pipeline?.projectConfig && <Muted size={12}>
          本轮仓库：{safeReviewText(pipeline.projectConfig.localPath || pipeline.projectConfig.repoUrl)}
          {pipeline.baseBranch && ` · ${safeReviewText(pipeline.baseBranch)}`}
          {!pipeline.projectConfig.repoUrl ? ' · 仅本地，不发布' : ` · 发布至 ${safeReviewText(pipeline.projectConfig.repoUrl)}`}
        </Muted>}
        {nested && !issue.joint && pipeline?.sessionId && <Muted>分析会话：{pipeline.sessionId}</Muted>}
        {pipeline && <PipelineBlock pipeline={pipeline} joint={!!issue.joint}>
          {needsReview && <Alert type="warning" showIcon style={{ marginTop: 8, padding: '6px 10px' }}
            message={<div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', fontSize: 13 }}>
              <b>{questions.length} 个待确认问题</b>
              <span style={{ flex: '1 1 16em', minWidth: 0 }}>{questions[0]}</span>
              <Button type="link" size="small" disabled={busy} onClick={requestFix}>查看并确认</Button>
            </div>} />}
        </PipelineBlock>}
        {reviewing && (canFix && reviewing === reviewKey && pipeline ? <ReviewDialog pipeline={pipeline} id={issue.id} title={issue.title}
          projectId={issue.projectId ?? 'default'} assignment={issue.assignment} projectName={projectName}
          busy={busy} error={reviewError} allowAnalyze={canAnalyze} onCancel={() => setReviewing(undefined)} onSubmit={async action => {
            setReviewError('')
            const message = await onReview(action)
            if (message) setReviewError(message)
            else setReviewing(undefined)
          }} /> : <StaleReview busy={busy} onCancel={() => setReviewing(undefined)} />)}
        {assignment}
  </>
  if (!nested) return <IssueCard issue={issue} label={projectName} buttons={buttons}>{content}</IssueCard>
  return <section aria-label={`${projectName} 项目任务`} style={{ borderTop: `1px solid ${BORDER}`, paddingTop: 10,
    display: 'flex', flexDirection: 'column', gap: 8 }}>
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      <b>{projectName}</b><Tag color={status.color}>{status.label}</Tag>
      <span style={{ flex: 1 }} />{buttons}
    </div>
    {content}
  </section>
}

type PanelProps = { ctx?: ClientContext; panel: Panel; panelMenu: React.ReactNode; onPanelChange: (panel: Panel) => void }

function readFilters(key: string): { filter: Filter; source: string; projectId: string } {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    return {
      filter: FILTERS.includes(saved?.filter) ? saved.filter : 'all',
      source: sourceOptions.some(option => option.value === saved?.source) ? saved.source : '',
      projectId: typeof saved?.projectId === 'string' ? saved.projectId : '',
    }
  } catch {
    return { filter: 'all', source: '', projectId: '' }
  }
}

/** 切换页面时重置临时操作状态，筛选仅按稳定的面板 ID 在当前窗口保留。 */
export default function IssuePanel(props: PanelProps) {
  return <PanelContent key={props.panel.id} {...props} />
}

function PanelContent({ ctx, panel, panelMenu, onPanelChange }: PanelProps) {
  const { token } = theme.useToken()
  const colors = {
    '--spec-robot-text': token.colorText,
    '--spec-robot-number': token.colorTextBase,
    '--spec-robot-secondary': token.colorTextSecondary,
    '--spec-robot-subtle': token.colorFillAlter,
    '--spec-robot-border': token.colorBorderSecondary,
  }
  const [board, setBoard] = useState<Board | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const filterKey = `dsh-spec-robot:filters:${panel.id}`
  const [initial] = useState(() => readFilters(filterKey))
  const [filter, setFilter] = useState<Filter>(initial.filter)
  const [source, setSource] = useState(initial.source)
  const [selection, setProjectId] = useState(initial.projectId)
  const [assigned, setAssigned] = useState('')
  const [routingNotice, setRoutingNotice] = useState<{ type: 'warning' | 'success' | 'error'; message: string }>()
  const [assigning, setAssigning] = useState<Record<number, boolean>>({})
  const routingLock = useRef<number>()
  const [rematching, setRematching] = useState<number>()
  const [jointBusy, setJointBusy] = useState<Record<number, boolean>>({})
  const jointLocks = useRef(new Set<number>())
  const [projectsOpen, setProjectsOpen] = useState(false)
  const projectRevision = useRef(0)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [busy, setBusy] = useState<Record<string, ActionKind>>({})
  const [actionErrors, setActionErrors] = useState<Record<string, string>>({})
  const latestLoad = useRef(0)

  const load = useCallback(async () => {
    const request = ++latestLoad.current
    const revision = projectRevision.current
    setLoading(true)
    try {
      const response = await fetch(ISSUE_ROUTE, { cache: 'no-store' })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const next = await response.json() as Board
      // 轮询期间若保存了项目，或另一个任务发起了更新的请求，忽略旧快照。
      if (revision !== projectRevision.current || request !== latestLoad.current) return
      setBoard(next)
      setError('')
    } catch (cause) {
      if (request === latestLoad.current) setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      if (request === latestLoad.current) setLoading(false)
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

  // 先按面板限定数据，再做交互式筛选。清空筛选不会恢复面板外的项目。
  const scopedIssues = useMemo(() => panelIssues(panel, Array.isArray(board?.issues) ? board.issues : []), [panel, board])
  const projects = panelProjects(panel, board?.projects ?? [])
  const projectNames = new Map(projects.map(p => [p.id, p.archived ? `${p.name}（已归档）` : p.name]))
  const boardLoaded = board !== null
  const validSelection = selection === UNASSIGNED ? panel.includeUnassigned : projectNames.has(selection)
  const canFilterProjects = showProjectFilter(panel, projects.length)
  const projectId = canFilterProjects && validSelection ? selection : ''
  useEffect(() => {
    if (!boardLoaded) return
    if (selection !== projectId) setProjectId(projectId)
    try { sessionStorage.setItem(filterKey, JSON.stringify({ filter, source, projectId })) }
    catch { /* 隐私模式禁用存储时仍保留本次打开期间的筛选。 */ }
  }, [boardLoaded, filterKey, filter, source, selection, projectId])
  const { counts, issues, unassigned } = useMemo(() => (
    filterBoard(scopedIssues, source, filter, projectId)
  ), [scopedIssues, source, filter, projectId])
  // 面板是视图，不是权限边界；人工分配仍可选择全部活动项目。
  const targets = assignmentOptions(board?.projects)
  const pendingLabel = `待分配 ${unassigned}`
  const filters = Array.from(projectNames, ([value, label]) => ({ value, label }))
  if (panel.includeUnassigned && (board?.botRoutes || unassigned || projectId === UNASSIGNED)) filters.unshift({ value: UNASSIGNED, label: pendingLabel })

  function onAssigned(updated: Issue, name: string) {
    projectRevision.current++
    setRoutingNotice(undefined)
    setAssigned(`问题 #${updated.id} 已分配至 ${name}`)
    setBoard(current => current && { ...current, issues: current.issues.map(i => i.id === updated.id ? updated : i) })
    void load()
  }

  function routingInfo(issue: Issue) {
    const { id } = issue
    const blocked = rematchBlock(board, id, !!jointBusy[id] || !!assigning[id] || Object.keys(busy).some(key => key.startsWith(`${id}:`)))
    const block = blocked || (rematching !== undefined ? '已有重新识别操作正在进行。' : '')
    return <RoutingInfo issue={issue} block={block} loading={rematching === id} onRematch={() => {
      if (block || jointLocks.current.has(id) || routingLock.current !== undefined) return
      if (issue.projectId !== null && !window.confirm(`重新识别问题 #${id}？\n匹配成功会替换整条问题的项目归属与全部分工，包括当前面板外的任务。未匹配则保留原归属。不会自动启动代码分析。`)) return
      void rematch(id)
    }} />
  }

  async function rematch(id: number) {
    routingLock.current = id
    setRematching(id)
    setAssigned('')
    setRoutingNotice(undefined)
    try {
      const response = await fetch('/dsh-spec-robot/rematch', {
        method: 'POST', mode: 'same-origin', redirect: 'error', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id }),
      })
      const result = await response.json() as { ok?: boolean; matched?: boolean; issue?: Issue; message?: string }
      const updated = result.issue
      if (!response.ok || !result.ok || updated?.id !== id || typeof result.matched !== 'boolean') {
        throw new Error(result.message || `结果未确认（HTTP ${response.status}），请刷新后核对。`)
      }
      projectRevision.current++
      setBoard(current => current && { ...current, issues: current.issues.map(item => item.id === id ? updated : item) })
      const visible = filterBoard(panelIssues(panel, [updated]), source, filter, projectId).issues.length > 0
      const notice = result.message || `#${id} ${result.matched ? '已更新项目归属。' : '未匹配，保留原归属。'}`
      setRoutingNotice({ type: result.matched ? 'success' : 'warning',
        message: `${notice}${visible ? '' : ' 已不在当前面板或筛选范围，请切换视图查看。'}` })
    } catch (cause) {
      setRoutingNotice({ type: 'error', message: `问题 #${id} 重新识别失败：${cause instanceof Error ? cause.message : '请刷新后重试。'}` })
    } finally {
      routingLock.current = undefined
      setRematching(undefined)
      void load()
    }
  }

  const segments = FILTERS.map((value) => ({
    value,
    label: `${value === 'all' ? '全部' : STATUS_META[value].label} ${counts[value]}`,
  }))

  async function runJoint(body: ReturnType<typeof jointBody>) {
    const { id } = body
    if (routingLock.current === id || jointLocks.current.has(id)) throw new Error('当前问题有操作正在进行，请稍后再试。')
    jointLocks.current.add(id)
    setJointBusy(current => ({ ...current, [id]: true }))
    try {
      const response = await fetch('/dsh-spec-robot/joint', {
        method: 'POST', mode: 'same-origin', redirect: 'error', headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      const result = await response.json() as { ok?: boolean; message?: string }
      if (!response.ok || result.ok !== true) throw new Error(result.message || `联合操作失败（HTTP ${response.status}）`)
      setRoutingNotice({ type: 'success', message: `#${id} ${result.message || '已受理联合操作，请在全部问题中查看进度。'}` })
    } finally {
      projectRevision.current++
      await load()
      jointLocks.current.delete(id)
      setJointBusy(current => ({ ...current, [id]: false }))
    }
  }

  /** POST 一个流水线动作，结束后立即刷新面板。 */
  const runAction = useCallback(async (kind: ActionKind, issue: Issue, fields = {}) => {
    if (routingLock.current === issue.id) return '项目归属正在重新识别，请稍后再试。'
    const key = `${issue.id}:${issue.projectId ?? 'default'}`
    setBusy(current => ({ ...current, [key]: kind }))
    setActionErrors(current => ({ ...current, [key]: '' }))
    let actionError = ''
    try {
      const route = kind === 'analyze' ? '/dsh-spec-robot/analyze' : kind === 'fix' ? '/dsh-spec-robot/fix' : '/dsh-spec-robot/publish'
      const response = await fetch(route, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(actionBody(kind, issue, fields)),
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
      if (actionError) setActionErrors(current => ({ ...current, [key]: actionError }))
      await load()
      setBusy(current => {
        const next = { ...current }
        delete next[key]
        return next
      })
    }
    return actionError
  }, [load])

  const ready = readyProjects(board)
  const analysisReady = readyProjects(board, 'analysisReady')
  const hints = new Map(projects.map(p => [p.id, p.archived ? '项目已归档，恢复后才能分析。'
    : board?.autofix?.enabled === false ? '本机流水线已暂停，请在设置 → 自动修复中开启总开关。'
    : analysisReady.has(p.id) ? undefined
    : !p.autoFix?.repoUrl && !p.autoFix?.localPath ? '请先在项目管理中配置代码仓库，再手动分析。'
    : '手动分析暂不可用，请检查插件版本和项目配置。']))

  function taskContent(issue: Issue, nested = false, jointManaged = false) {
    const project = issue.projectId ?? 'default'
    const key = `${issue.id}:${project}`
    return <TaskContent key={`${key}:${issue.pipeline?.analysisId ?? ''}`} issue={issue} nested={nested}
      routing={nested ? undefined : routingInfo(issue)} rematching={rematching === issue.id}
      projectName={issue.projectId === null ? '待分配' : projectNames.get(project) ?? (issue.projectId || '默认项目')}
      autofixReady={!jointManaged && issueReady(ready, issue.projectId)}
      analysisReady={!jointManaged && issueReady(analysisReady, issue.projectId)}
      analysisHint={jointManaged || issue.projectId === null ? undefined : hints.get(project)}
      assignment={issue.projectId === null && (board?.botRoutes && !issue.pipeline
        ? <AssignProject issue={issue} options={targets} onAssigned={onAssigned} disabled={rematching === issue.id}
          onSaving={saving => setAssigning(current => ({ ...current, [issue.id]: saving }))} />
        : <Muted>无法分配此问题，请核对流水线状态和插件版本。</Muted>)}
      busyKind={busy[key] ?? null} actionError={actionErrors[key]}
      onAnalyze={() => { void runAction('analyze', issue) }}
      onReview={({ kind, ...fields }) => runAction(kind, issue, fields)}
      onPublish={() => { void runAction('publish', issue) }}
      onPublishConfirm={() => { void runAction('publish-confirm', issue) }}
    />
  }

  return (
    <div style={{ ...colors, height: '100%', display: 'flex', flexDirection: 'column', padding: '14px 20px 0' }}>
      <style>{'@container (max-width: 400px) { .spec-robot-ac-row > .spec-robot-ac-text { grid-column: 1 / -1; grid-row: 2 } }'}</style>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
        <span style={{ fontSize: 15, fontWeight: 600, color: INK, overflowWrap: 'anywhere' }}>{panel.pageTitle || panel.title}</span>
        {panelMenu}
        <Muted>共 {counts.all} 条</Muted>
        {canFilterProjects && <Select size="small" aria-label="筛选项目" style={{ width: 150 }} allowClear showSearch optionFilterProp="label"
          placeholder={panel.projectIds === null ? '全部项目' : panel.projectIds.length ? '本面板项目' : '仅待分配'}
          value={projectId || undefined} onChange={value => setProjectId(value ?? '')}
          options={filters} />}
        <Select
          size="small"
          aria-label="筛选问题来源"
          style={{ width: 116 }}
          allowClear
          placeholder="全部来源"
          value={source || undefined}
          onChange={value => setSource(value ?? '')}
          options={sourceOptions}
        />
        <span style={{ flex: 1 }} />
        {canFilterProjects && unassigned > 0 && projectId !== UNASSIGNED && <Button size="small" onClick={() => setProjectId(UNASSIGNED)}>{pendingLabel}</Button>}
        <Button size="small" disabled={!board?.projects} onClick={() => setProjectsOpen(true)}>项目管理</Button>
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

      <SettingsDrawer ctx={ctx} open={settingsOpen} onClose={() => {
        setSettingsOpen(false)
        projectRevision.current++
        void load()
      }} />
      {projectsOpen && board && <ProjectManager projects={board.projects} botProjects={board.botProjects} enabled={board.autofix?.enabled}
        scope={{ panel, onChange: next => { onPanelChange(next); setProjectId('') } }}
        botRoutes={board.botRoutes} knownGroups={board.knownGroups}
        onClose={() => setProjectsOpen(false)} onChange={state => {
          projectRevision.current++
          setBoard(current => current && { ...current, ...state })
        }} />}

      <Segmented
        options={segments}
        value={filter}
        onChange={(value) => setFilter(value as Filter)}
        style={{ marginBottom: 12 }}
      />

      {assigned && <Alert type="success" role="status" message={assigned} closable afterClose={() => setAssigned('')} style={{ marginBottom: 8 }} />}
      {routingNotice && <Alert role={routingNotice.type === 'error' ? 'alert' : 'status'} {...routingNotice} showIcon closable
        onClose={() => setRoutingNotice(undefined)} style={{ marginBottom: 8, overflowWrap: 'anywhere' }} />}
      <div style={{ flex: 1, overflowY: 'auto', paddingBottom: 12 }}>
        {error && <Alert type="error" showIcon message="操作或加载失败" description={error} />}
        {board === null && error ? null : board === null ? (
          <div style={{ padding: 24, textAlign: 'center' }}><Spin /></div>
        ) : !scopedIssues.length ? (
          <Empty description={panel.projectIds?.length === 0 ? '暂无待分配问题' : '本面板范围内暂无问题。通过已接入的消息渠道提交反馈后，可在这里查看。'} />
        ) : issues.length === 0 ? (
          <Empty description="没有符合当前筛选条件的问题">
            <Button size="small" onClick={() => { setProjectId(''); setSource(''); setFilter('all') }}>清除全部筛选</Button>
          </Empty>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {issues.map(issue => {
              const { tasks, ...shared } = issue
              if (!tasks) return taskContent(issue)
              const names = tasks.map(task => projectNames.get(task.projectId) ?? task.projectId)
              const failed = tasks.filter(task => actionErrors[`${issue.id}:${task.projectId}`] ||
                ['failed', 'fix_failed', 'verify_failed'].includes(task.pipeline?.status ?? '')).length
              const joint = board && jointView(board, issue.id)
              const content = tasks.map(task => taskContent({ ...shared, ...task }, true, !!joint || !!issue.correction))
              return <IssueCard key={issue.id} issue={issue} label={names.join('、')}>
                {routingInfo(issue)}
                {joint && <JointPanel model={joint} visible={tasks.length} busy={!!jointBusy[issue.id] || rematching === issue.id}
                  onSubmit={runJoint} />}
                {tasks.length === 1 ? content : <details>
                  <summary style={{ cursor: 'pointer', color: INK }}>
                    项目任务 · 已完成 {tasks.filter(task => task.status === 'done').length}/{tasks.length}
                    {failed > 0 && <Tag color="error" style={{ marginInlineStart: 8 }}>失败 {failed}</Tag>}
                  </summary>
                  <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, marginTop: 8 }}>{content}</div>
                </details>}
              </IssueCard>
            })}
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
