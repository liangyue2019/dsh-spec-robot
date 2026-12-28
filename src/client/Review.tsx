import React, { useState } from 'react'
import { Alert, Button, Input, Modal, Space, theme } from 'antd'
import { feedbackForDisplay, platformLabel, reviewAction, reviewItems } from './pipelineView'
import type { ReviewAction } from './pipelineView'
import type { Issue, IssuePipeline } from './types'

export function Feedback({ issue }: { issue: Issue }) {
  const { token } = theme.useToken()
  const [expanded, setExpanded] = useState(false)
  const { label, text, preview } = feedbackForDisplay(issue)
  if (!text) return null
  return (
    <div style={{ color: token.colorTextSecondary, fontSize: 13, whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>
      {label}：{expanded ? text : preview.replace(/\s+/g, ' ')}
      {preview !== text && <Button type="link" size="small" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? '收起原文' : '查看全文'}
      </Button>}
    </div>
  )
}

export function SourceInfo({ issue }: { issue: Issue }) {
  const { token } = theme.useToken()
  const { reporter, conversation, pipeline } = issue
  if (!reporter && !conversation && !issue.botId && !issue.accountId && !pipeline?.sessionId && !issue.sourceText) return null
  return (
    <details style={{ fontSize: 12, color: token.colorTextSecondary, overflowWrap: 'anywhere' }}>
      <summary style={{ cursor: 'pointer' }}>{platformLabel(issue.platform)}{conversation?.startsWith('group:') ? ' 群聊' : ''} · 来源与会话</summary>
      {issue.botId && <div>机器人 ID：{issue.botId}</div>}
      {issue.accountId && <div>机器人账号：{issue.accountId}</div>}
      {reporter && <div>提交者：{reporter}</div>}
      {conversation && <div>来源：{conversation}</div>}
      {pipeline?.sessionId && <div>分析会话：{pipeline.sessionId}</div>}
      {issue.sourceText && issue.summary && issue.summary !== issue.sourceText && <div>问题摘要：{issue.summary}</div>}
    </details>
  )
}

export function ReviewDialog({ pipeline, id, projectName, onCancel, onSubmit, allowAnalyze, busy, error }: {
  projectName: string
  busy: boolean; error: string
  pipeline: IssuePipeline; id: number; onCancel: () => void; onSubmit: (action: ReviewAction) => void; allowAnalyze: boolean
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const questions = reviewItems(pipeline.spec?.openQuestions)
  const assumptions = reviewItems(pipeline.spec?.assumptions)
  const action = reviewAction(pipeline, editing ? 'clarify' : 'confirm', draft)
  return (
    <Modal open centered title={<span style={{ overflowWrap: 'anywhere' }}>#{id} · {projectName} · {editing ? '补充信息' : '确认修复方案'}</span>} onCancel={onCancel}
      closable={!busy} maskClosable={!busy} keyboard={!busy}
      styles={{ body: { maxHeight: '55vh', overflowY: 'auto', overflowWrap: 'anywhere' } }}
      footer={<Space wrap>
        <Button disabled={busy} onClick={onCancel}>取消</Button>
        {allowAnalyze && <Button disabled={busy} onClick={() => setEditing(!editing)}>{editing ? '返回确认' : '补充信息'}</Button>}
        <Button type="primary" loading={busy} disabled={!action || busy} onClick={() => action && onSubmit(action)}>
          {editing ? '补充并重新分析' : assumptions.length ? '按当前假设修复' : '仍按当前方案修复'}
        </Button>
      </Space>}>
      <b>待确认问题</b>
      <ol>{questions.map((q, i) => <li key={i}>{q}</li>)}</ol>
      <b>当前假设</b>
      {assumptions.length ? <ul>{assumptions.map((a, i) => <li key={i}>{a}</li>)}</ul> : <p>未记录假设，建议先补充信息。</p>}
      {editing ? <>
        <p>补充内容会保存并发给分析会话，重新分析将替换现有分析、修复和验证记录，不会启动修复。请勿填写凭据。</p>
        <Input.TextArea disabled={busy} aria-label="补充信息" placeholder="例如：在哪一步停留最久？" rows={4} maxLength={1000}
          value={draft} onChange={event => setDraft(event.target.value)} />
      </> : <p>确认后将启动修复和独立验证；验证全部通过后可能自动推送分支并创建草稿 PR。</p>}
      {error && <Alert type="error" showIcon message={error} />}
    </Modal>
  )
}
