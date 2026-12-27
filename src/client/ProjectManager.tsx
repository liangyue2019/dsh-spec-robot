import React, { useEffect, useState } from 'react'
import { Alert, Button, Drawer, Input, Select, Tag, theme } from 'antd'
import type { Bot } from './configModel'
import { platformLabel } from './pipelineView'
import type { ProjectState } from './types'

type Action = { action: 'create'; name: string } | { action: 'rename'; id: string; name: string }
  | { action: 'archive' | 'restore'; id: string } | { action: 'bind'; botId: string; projectId: string }

const row = { display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 }

export default function ProjectManager({ projects, botProjects, onChange, onClose }: ProjectState & {
  onChange: (state: ProjectState) => void; onClose: () => void
}) {
  const { token } = theme.useToken()
  const [bots, setBots] = useState<Bot[]>()
  const [botError, setBotError] = useState(false)
  const [draft, setDraft] = useState({ id: '', name: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    async function loadBots() {
      try {
        const response = await fetch('/dsh-spec-robot/bots', { signal, cache: 'no-store', mode: 'same-origin' })
        const data = await response.json()
        if (!response.ok || !Array.isArray(data?.bots)) throw new Error()
        if (!signal.aborted) setBots(data.bots)
      } catch {
        if (!signal.aborted) setBotError(true)
      }
    }
    void loadBots()
    return () => controller.abort()
  }, [])

  async function save(action: Action) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/dsh-spec-robot/projects', {
        method: 'POST', mode: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(action),
      })
      const data = await response.json()
      if (!response.ok || !Array.isArray(data?.projects) || !data.botProjects) {
        throw new Error(data?.error || `项目保存失败（HTTP ${response.status}）`)
      }
      onChange({ projects: data.projects, botProjects: data.botProjects })
      if (action.action === 'create' || action.action === 'rename') setDraft({ id: '', name: '' })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '项目保存失败，请刷新后重试。')
    } finally {
      setBusy(false)
    }
  }

  const options = projects.filter(p => !p.archived).map(p => ({ value: p.id,
    label: p.id === 'default' ? `${p.name}（解除绑定）` : p.name }))
  return <Drawer open title="项目管理" width={480} onClose={onClose} closable={!busy} maskClosable={!busy} keyboard={!busy}>
    <p style={{ color: token.colorTextSecondary }}>仅默认项目支持自动修复。归档后仍可筛选历史问题。</p>
    <form style={row} onSubmit={event => {
      event.preventDefault()
      const name = draft.name.trim()
      if (!name) return setError('请输入项目名称。')
      void save(draft.id ? { action: 'rename', id: draft.id, name } : { action: 'create', name })
    }}>
      <Input aria-label="项目名称" placeholder="项目名称（最多 64 字）" disabled={busy} value={draft.name}
        onChange={e => setDraft({ ...draft, name: e.target.value })} />
      <Button type="primary" htmlType="submit" disabled={busy}>{draft.id ? '保存名称' : '新建项目'}</Button>
      {draft.id && <Button disabled={busy} onClick={() => { setDraft({ id: '', name: '' }); setError('') }}>取消</Button>}
    </form>
    {error && <Alert type="error" role="alert" message={error} style={{ marginBottom: 10 }} />}
    {projects.map(p => <div key={p.id} style={row}>
      <span style={{ flex: 1, overflowWrap: 'anywhere' }}>{p.name}</span>
      {p.id === 'default' && <Tag>默认</Tag>}
      {p.archived && <Tag>已归档</Tag>}
      <Button size="small" disabled={busy || !!draft.id} onClick={() => { setDraft({ id: p.id, name: p.name }); setError('') }}>改名</Button>
      {p.id !== 'default' && <Button size="small" disabled={busy || !!draft.id}
        onClick={() => void save({ action: p.archived ? 'restore' : 'archive', id: p.id })}>{p.archived ? '恢复' : '归档'}</Button>}
    </div>)}
    <h3>机器人绑定</h3>
    <p style={{ color: token.colorTextSecondary }}>选择后立即保存，仅影响新消息。未绑定的机器人使用默认项目。</p>
    {botError ? <Alert type="error" message="机器人列表加载失败，请重新打开项目管理。" />
      : !bots ? '正在加载机器人…' : !bots.length ? '暂无机器人，请先在设置中接入。'
        : bots.map(bot => <div key={bot.id} style={row}>
          <span style={{ flex: 1, overflowWrap: 'anywhere' }}>{platformLabel(bot.platform)} · {bot.name}</span>
          <Select aria-label={`${bot.name} 的项目`} style={{ width: '52%' }} options={options} disabled={busy}
            value={botProjects[bot.id] ?? 'default'} onChange={projectId => void save({ action: 'bind', botId: bot.id, projectId })} />
        </div>)}
  </Drawer>
}
