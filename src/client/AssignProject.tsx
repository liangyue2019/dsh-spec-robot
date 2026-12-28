import React, { useState } from 'react'
import { Alert, Button, Select } from 'antd'
import type { Issue } from './types'
import type { assignmentOptions } from './pipelineView'

function assignmentReason(reason?: string) {
  switch (reason) {
    case 'unbound': return '机器人没有关联项目'
    case 'unknown-key': return '未识别到有效项目标识'
    case 'out-of-scope': return '项目不在当前路由范围内'
    case 'conflict': return '消息包含多个项目标识'
    default: return '未能确定项目归属'
  }
}

export default function AssignProject({ issue, options, onAssigned, disabled, onSaving }: {
  issue: Issue
  options: ReturnType<typeof assignmentOptions>
  onAssigned: (updated: Issue, name: string) => void
  disabled: boolean
  onSaving: (saving: boolean) => void
}) {
  const [selected, setSelected] = useState<string>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const target = options.find(o => o.value === selected)
  async function assign() {
    if (disabled || saving || !target) return
    onSaving(true)
    setSaving(true)
    setError('')
    try {
      const response = await fetch('/dsh-spec-robot/projects', {
        method: 'POST', mode: 'same-origin', redirect: 'error', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'assign', id: issue.id, projectId: target.value }),
      })
      const data = await response.json()
      if (!response.ok || data?.issue?.id !== issue.id || data.issue.projectId !== target.value) {
        throw new Error(data?.error || `分配结果未确认（HTTP ${response.status}），请刷新后核对。`)
      }
      onAssigned(data.issue, target.label)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '分配失败，请刷新后重试。')
    } finally { setSaving(false); onSaving(false) }
  }
  return <div style={{ background: 'var(--spec-robot-subtle)', padding: 10, borderRadius: 6 }}>
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      <span style={{ flex: '1 1 220px' }}>{assignmentReason(issue.routingReason)}。可手动分配一次，请核对目标。分配后不会自动启动分析。</span>
      <Select aria-label={`问题 #${issue.id} 的目标项目`} style={{ width: 200, maxWidth: '100%' }} size="small"
        showSearch optionFilterProp="label" options={options} placeholder="选择目标项目" value={target?.value}
        disabled={disabled || saving || !options.length} onChange={value => { setSelected(value); setError('') }} />
      <Button size="small" type="primary" disabled={disabled || !target || saving} loading={saving} onClick={assign}>确认分配</Button>
    </div>
    {error && <Alert role="alert" type="error" message={error} style={{ marginTop: 8 }} />}
  </div>
}
