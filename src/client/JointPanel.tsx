import React, { useState } from 'react'
import { Alert, Button, Input, Modal, Space, Tag, theme } from 'antd'
import type { JointRun } from './types'
import { PlanContent, PlanReview, StaleReview, safeReviewText } from './Review'
import { jointBody, pendingJointDecisions, pipelineStatusLabel, type JointAction, type JointView } from './pipelineView'

const stages: Record<JointRun['status'], string> = {
  preparing: '准备工作区', analyzing: '联合分析中', planned: '待确认方案', fixing: '协同修复中',
  verifying: '联合验证中', verified: '联合验证通过', publishing: '发布中', published: '发布完成',
  partial: '部分验证，禁止发布', failed: '失败',
}
const phases = { analysis: '分析', fix: '修复', verify: '验证', publish: '发布' }

function Plan({ model }: { model: JointView }) {
  const { joint, participants } = model
  if (!joint) return null
  const names = new Map(participants.map(({ task, name }) => [task.projectId, name]))
  const parts = participants.map(({name, task}) => ({name, projectId:task.projectId,
    assignment:task.assignment, pipeline:task.pipeline ?? {status:'preparing' as const}}))
  return <div style={{ display: 'grid', gap: 12, marginTop: 12, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
    <PlanContent title={model.title} joint={joint} parts={parts} />
    {!!joint.batches?.length && <div><b>执行顺序：</b>{joint.batches.map(batch =>
      batch.map(id => names.get(id) || id).join(' ＋ ')).join(' → ')}（同批并行）</div>}
    {joint.fixSummary && <div><b>协同修复结果：</b>{safeReviewText(joint.fixSummary)}</div>}
  </div>
}

export default function JointPanel({ model, visible, busy, onSubmit }: {
  model: JointView; visible: number; busy: boolean
  onSubmit: (body: ReturnType<typeof jointBody>) => Promise<void>
}) {
  const { token } = theme.useToken()
  const { id, joint, participants, names, block } = model
  const [dialog, setDialog] = useState<{ action: JointAction; runId?: string; reviewKey: string }>()
  const reviewKey = JSON.stringify([id, joint?.runId, joint?.reviewVersion, participants.map(({ task }) =>
    [task.projectId, task.status, task.pipeline?.analysisId, task.pipeline?.status])])
  const parts = participants.flatMap(({ task, name }) => task.pipeline
    ? [{ projectId: task.projectId, name, assignment: task.assignment, pipeline: task.pipeline }] : [])
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const scope = `全部 ${names.length} 个项目：${names.join('、')}`
  const integration = joint?.integration
  const pending = pendingJointDecisions(joint)
  const open = (action: JointAction) => {
    setError('')
    setDraft('')
    setDialog({ action, runId: joint?.runId, reviewKey })
  }
  async function execute(action: JointAction, runId?: string, text = '') {
    if (busy) return
    setError('')
    try {
      await onSubmit(jointBody(model, action, runId, text))
      setDialog(undefined)
      setDraft('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '请求失败，请刷新后核对进度。')
    }
  }
  const status = joint?.status
  const active = status && ['preparing', 'analyzing', 'fixing', 'verifying', 'publishing'].includes(status)
  const label = joint?.status === 'failed' ? `${phases[joint.phase]}失败` : status ? stages[status] : '待联合分析'
  const title = dialog?.action === 'fix' ? '确认联合方案' : dialog?.action === 'publish' ? '重试发布' : joint ? '重新联合分析' : '补充分析要求'
  const errorAlert = error && <Alert role="alert" type="error" showIcon message={error} />
  return <section aria-label={`问题 #${id} 联合流程`} style={{ border: `1px solid ${token.colorBorderSecondary}`,
    borderRadius: token.borderRadius, padding: 12, display: 'grid', gap: 8, fontSize: 13, lineHeight: 1.6, overflowWrap: 'anywhere' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
      <b>联合流程</b>
      <Tag role="status" color={status === 'failed' ? 'error' : active ? 'processing'
        : status === 'planned' || status === 'partial' ? 'warning' : status ? 'success' : 'default'}>{label}</Tag>
      <span style={{ flex: 1 }} />
      {model.analyze && !joint && <Button size="small" disabled={busy} onClick={() => open('analyze')}>补充信息</Button>}
      {model.analyze && <Button size="small" type={joint ? 'default' : 'primary'} disabled={busy}
        onClick={() => joint ? open('analyze') : void execute('analyze')}>{joint ? '重新联合分析' : '联合分析'}</Button>}
      {status === 'planned' && <Button size="small" type="primary" disabled={busy || !model.fix} onClick={() => open('fix')}>确认联合方案</Button>}
      {model.publish && <Button size="small" type="primary" disabled={busy} onClick={() => open('publish')}>重试发布</Button>}
    </div>
    <div style={{ color: visible < names.length ? token.colorWarningText : token.colorTextSecondary }}>
      {visible < names.length && `当前只显示 ${visible} 项。`}联合操作涉及{scope}。
    </div>
    {pending.length > 0 && <section aria-label="待决事项" style={{ display: 'grid', gap: 6, padding: '8px 12px',
      background: token.colorFillAlter, borderRadius: token.borderRadius, lineHeight: 1.6 }}>
      <div><b>待决事项（{pending.length}）</b>{model.fix && <span style={{ color: token.colorTextSecondary }}> 在「确认联合方案」中答复</span>}</div>
      {pending.map((item, index) => <div key={index}>
        <div>{index + 1}. {'required' in item && item.required && <Tag color="gold">必答</Tag>}{safeReviewText(item.question)}</div>
        {'options' in item && <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 16px', marginTop: 4 }}>
          {item.options.map((option, k) => <span key={k}>{safeReviewText(option.label)} {k === item.recommendedIndex && <Tag color="blue">推荐</Tag>}</span>)}
        </div>}
      </div>)}
    </section>}
    {block && !active && status !== 'published' &&
      <div style={{ color: token.colorWarningText }}>{block}</div>}
    {model.testWarning && (!joint || status === 'planned') && <div style={{ color: token.colorWarningText }}>{model.testWarning}</div>}
    {!dialog && errorAlert}
    {joint?.workspaceWarning && <Alert type="warning" role="status" message={joint.workspaceWarning} showIcon />}
    {joint?.error && <Alert type="error" role="alert" message={joint.error} showIcon />}
    {(joint?.review || joint?.summary || joint?.contract) && <details key={joint.runId}>
      <summary style={{ cursor: 'pointer' }}>联合方案与约定</summary><Plan model={model} />
    </details>}
    {integration && <div style={{ whiteSpace: 'pre-wrap' }}>
      <b>联合环境测试：</b><Tag color={integration.status === 'passed' ? 'green' : integration.status === 'missing' ? 'gold' : 'red'}>
        {integration.status === 'passed' ? '测试通过' : integration.status === 'missing' ? '未执行' : '测试失败'}
      </Tag>{safeReviewText(integration.evidence)}
      {!!integration.projects?.length && <details>
        <summary style={{ cursor: 'pointer' }}>各项目测试版本与证据</summary>
        {integration.projects.map(row => <div key={row.projectId}>
          <b>{participants.find(p => p.task.projectId === row.projectId)?.name || row.projectId}</b>
          {' · '}<code>{row.commit}</code>：{safeReviewText(row.evidence)}
        </div>)}
      </details>}
    </div>}
    {joint?.verification && <div style={{ whiteSpace: 'pre-wrap' }}><b>联合验收：</b>{safeReviewText(joint.verification)}</div>}
    {joint && <details style={{ fontSize: 12, color: token.colorTextSecondary }}>
      <summary style={{ cursor: 'pointer' }}>协调会话与项目进度</summary>
      {joint.workspaceId && <div>工作区：{joint.workspaceId}{joint.round && ` · 第${joint.round}轮`}</div>}
      {(['analysis', 'fix', 'verify'] as const).map(phase => joint.sessions?.[phase] &&
        <div key={phase}>{phases[phase]}主会话：{joint.sessions[phase]}</div>)}
      {participants.map(({ task, name }) => {
        const p = task.pipeline
        return <div key={task.projectId} style={{ marginTop: 4 }}><b>{name}</b> · {p?.status === 'pr_ready' ? '已发布'
          : p?.status === 'verified' && !p.projectConfig?.repoUrl ? '仅本地，已验证'
          : p?.status === 'fixed' ? '已修复，等待联合验证' : p ? pipelineStatusLabel(p.status) : '等待调度'}
          {p?.error && <div>{p.error}</div>}
          {p?.sessionId && <div>分析：{p.sessionId}</div>}
          {p?.fixSessionId && <div>修复：{p.fixSessionId}</div>}
          {p?.verifySessionId && <div>验证：{p.verifySessionId}</div>}
        </div>
      })}
    </details>}
    {dialog?.action === 'fix' && (joint && model.fix && dialog.reviewKey === reviewKey && parts.length === participants.length
      ? <PlanReview id={id} title={model.title} joint={joint} busy={busy} parts={parts}
          error={error} testWarning={model.testWarning} allowAnalyze={model.analyze} onCancel={() => setDialog(undefined)} submit={async (fix, fields) => {
            const body = jointBody(model, fix ? 'fix' : 'analyze', dialog.runId, fields.clarification)
            await onSubmit({ ...body, ...fields })
            setDialog(undefined)
          }} />
      : <StaleReview busy={busy} onCancel={() => setDialog(undefined)} />)}
    {dialog && dialog.action !== 'fix' && <Modal open centered title={`#${id} · ${title}`} onCancel={() => setDialog(undefined)}
      closable={!busy} maskClosable={!busy} keyboard={!busy} styles={{ body: { maxHeight: '60vh', overflowY: 'auto', overflowWrap: 'anywhere' } }}
      footer={<Space wrap>
        <Button disabled={busy} onClick={() => setDialog(undefined)}>取消</Button>
        <Button type="primary" loading={busy} disabled={busy || !model[dialog.action] || dialog.runId !== joint?.runId}
          onClick={() => void execute(dialog.action, dialog.runId, draft)}>
          {dialog.action === 'publish' ? '确认重试发布' : joint ? '确认重新分析' : '开始联合分析'}
        </Button>
      </Space>}>
      <p><b>本次将操作{scope}。</b></p>
      {dialog.action !== 'analyze' && participants.map(({ task, name }) => {
        const config = task.pipeline?.projectConfig
        return <div key={task.projectId}><b>{name}：</b>{safeReviewText(config?.repoUrl || '仅本地，不推送')}</div>
      })}
      {dialog.action === 'analyze' && joint && <Alert type="warning" showIcon message="将替换现有分析方案、修复及验证记录，并可能丢弃未推送的修复。新方案需要重新确认。" />}
      {dialog.action !== 'publish' && <label style={{ display: 'block', marginBlock: 10 }}>
        补充分析要求（选填，将保存并发给 Agent，请勿填写凭据）
        <Input.TextArea disabled={busy} value={draft} maxLength={1000} rows={4} onChange={e => setDraft(e.target.value)} />
      </label>}
      {(!model[dialog.action] || dialog.runId !== joint?.runId) && <Alert type="warning" message="流程或项目权限已变化，请关闭后重新审阅。" />}
      {errorAlert}
    </Modal>}
  </section>
}
