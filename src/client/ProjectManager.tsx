import React, { useEffect, useState } from 'react'
import { Alert, Button, Drawer, Tag, theme } from 'antd'
import { drawerInset, hasProjectSettings, hasRouting, projectStatus, relatedBots, reloadProjects, type Bot } from './configModel'
import RouteEditor, { requestProjects, routeSummary } from './RouteEditor'
import { platformLabel } from './pipelineView'
import ProjectEditor, { type ProjectSave } from './ProjectEditor'
import type { Project, ProjectState } from './types'

type Action = ProjectSave
  | { action: 'archive' | 'restore'; id: string }

const row = { display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 }

export default function ProjectManager({ projects, botProjects, botRoutes, knownGroups, onChange, onClose, initialProjectId, enabled }: ProjectState & {
  initialProjectId?: string
  onChange: (state: ProjectState) => void; onClose: () => void
}) {
  const { token } = theme.useToken()
  const [bots, setBots] = useState<Bot[]>()
  const [botError, setBotError] = useState(false)
  // 保留打开时的快照；面板轮询不能覆盖正在编辑的草稿。
  const [editing, setEditing] = useState<Project | 'new' | undefined>(() => projects.find(p => p.id === initialProjectId))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [routing, setRouting] = useState<Bot>()
  const state = { projects, botProjects, botRoutes, knownGroups, enabled }
  const compatible = hasProjectSettings(state) && hasRouting(state)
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
    if (busy || !compatible) return
    setBusy(true)
    setNotice('')
    setError('')
    try {
      const data = await requestProjects({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(action) })
      onChange(data)
      setEditing(undefined)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '项目保存失败，请刷新后重试。')
    } finally {
      setBusy(false)
    }
  }

  const edit = (p?: Project | 'new') => { setEditing(p); setError('') }
  const locked = busy || ((!!editing || !!routing) && compatible)
  return <Drawer open rootStyle={drawerInset} title="项目管理" width={520} onClose={onClose} closable={!locked} maskClosable={!locked} keyboard={!locked}
    footer={<div style={{ textAlign: 'right' }}><Button disabled={locked} onClick={onClose}>关闭</Button></div>}>
    {!compatible && <Alert type="warning" role="alert" message={reloadProjects} style={{ marginBottom: 12 }} />}
    <Button type="primary" block style={{ marginBottom: 16 }} disabled={locked || !compatible} onClick={() => edit('new')}>新建项目</Button>
    {editing && compatible && <ProjectEditor project={editing === 'new' ? undefined : editing} busy={busy} error={error}
      bots={bots} botError={botError} state={state} enabled={enabled} onSave={save} onCancel={() => edit()} />}
    {routing && compatible && <RouteEditor bot={routing} state={state} onClose={() => setRouting(undefined)}
      onChange={next => { onChange(next); setNotice(`「${routing.name}」路由已保存，仅影响新消息。`) }} />}
    {error && !editing && <Alert type="error" role="alert" message={error} style={{ marginBottom: 10 }} />}
    {projects.map(p => {
      const source = p.autoFix?.localPath || p.autoFix?.repoUrl
      const status = projectStatus(p, enabled !== false)
      return <div key={p.id} style={{ ...row, flexWrap: 'wrap', padding: 12, borderRadius: token.borderRadiusLG,
        border: `1px solid ${token.colorBorderSecondary}` }}>
        <strong style={{ flex: '1 1 140px', overflowWrap: 'anywhere' }}>{p.name}{p.key && ` · ${p.key}`}</strong>
        {p.id === 'default' && <Tag>默认</Tag>}
        <Tag color={status === '已就绪' ? 'success' : undefined}>{status}</Tag>
        <Button size="small" disabled={locked || !compatible} onClick={() => edit(p)}>编辑</Button>
        {p.id !== 'default' && <Button size="small" disabled={locked || !compatible}
          onClick={() => void save({ action: p.archived ? 'restore' : 'archive', id: p.id })}>{p.archived ? '恢复' : '归档'}</Button>}
        <div style={{ width: '100%', color: token.colorTextSecondary, fontSize: 12, overflowWrap: 'anywhere' }}>
          {p.inherited && '沿用旧配置 · '}{!compatible ? '无法读取仓库配置' : source ? `${source} · ${p.autoFix.baseBranch || '默认分支'}` : '未设置代码仓库'}
          {compatible && <div>代码保存路径：{p.autoFix.codePath || '插件默认目录'}</div>}
          {bots && compatible && <div>关联机器人：{relatedBots(state, bots, p.id).length} 台</div>}
        </div>
      </div>
    })}
    <h3>机器人路由</h3>
    {notice && <Alert type="success" role="status" message={notice} />}
    <p style={{ color: token.colorTextSecondary }}>一台机器人可关联多个项目。旧版未配置的机器人沿用默认项目，手动清空后新问题进入待分配。归档前请先取消关联。</p>
    {botError ? <Alert type="error" message="机器人列表加载失败，请重新打开项目管理。" />
      : !bots ? '正在加载机器人…' : !bots.length ? '暂无机器人，请先在设置中接入。'
        : bots.map(bot => <div key={bot.id} style={row}>
          <div style={{ flex: 1, overflowWrap: 'anywhere' }}>
            <strong>{platformLabel(bot.platform) === bot.name ? bot.name : `${platformLabel(bot.platform)} · ${bot.name}`}</strong>
            {compatible && <div style={{ fontSize: 12, color: token.colorTextSecondary }}>{routeSummary(state, bot.id)}</div>}
          </div>
          <Button size="small" disabled={locked || !compatible} onClick={() => { setNotice(''); setRouting(bot) }}>项目路由</Button>
        </div>)}
  </Drawer>
}
