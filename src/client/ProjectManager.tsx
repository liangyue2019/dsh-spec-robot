import React, { useEffect, useState } from 'react'
import { Alert, Button, Drawer, Select, Tag, theme } from 'antd'
import { createdProjectId, linkProjects, panelProjects, unlinkProject, type Panel } from './panelModel'
import { drawerInset, hasProjectSettings, hasRouting, projectStatus, routeForBot, reloadProjects, type Bot } from './configModel'
import RouteEditor, { requestProjects, routeSummary } from './RouteEditor'
import { platformLabel } from './pipelineView'
import ProjectEditor, { type ProjectSave } from './ProjectEditor'
import type { Project, ProjectState } from './types'

type Action = ProjectSave
  | { action: 'archive' | 'restore'; id: string }

const row = { display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 }

export default function ProjectManager({ projects, botProjects, botRoutes, knownGroups, onChange, onClose, initialProjectId, enabled, scope, sessionBlocked, onSessionOpened }: ProjectState & {
  sessionBlocked?: boolean; onSessionOpened?: () => void
  scope?: { panel: Panel; onChange: (panel: Panel) => void }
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
  const [linking, setLinking] = useState(false)
  const [selection, setSelection] = useState<string[]>([])
  const panel = scope?.panel
  const visible = panel ? panelProjects(panel, projects) : projects
  const selectable = panel?.projectIds != null
  const lastRequired = panel?.projectIds?.length === 1 && !panel.includeUnassigned
  const available = projects.filter(p => !p.archived && !visible.includes(p))
  const selected = selection.filter(id => available.some(p => p.id === id))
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
      if (action.action === 'create' && scope && selectable) {
        try {
          const id = createdProjectId(projects, data.projects, action.name)
          scope.onChange(linkProjects(scope.panel, [id]))
          setNotice(`已创建「${action.name}」并加入当前面板。`)
        } catch {
          setError(`「${action.name}」已创建，但未加入当前面板。请使用「关联已有项目」重试，不要重复新建。`)
        }
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '项目保存失败，请刷新后重试。')
    } finally {
      setBusy(false)
    }
  }

  function updateScope(remove?: Project) {
    if (!scope || !selectable || (!remove && !selected.length)) return
    setError('')
    setNotice('')
    try {
      const next = remove ? unlinkProject(scope.panel, remove.id) : linkProjects(scope.panel, selected)
      scope.onChange(next)
      setSelection([])
      setLinking(false)
      setNotice(remove ? `已将「${remove.name}」移出本面板，项目及机器人关联不变。` : `已关联 ${selected.length} 个项目。`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '面板范围保存失败。')
    }
  }
  const edit = (p?: Project | 'new') => { setEditing(p); setError(''); setNotice('') }
  const locked = busy || ((!!editing || !!routing) && compatible)
  return <Drawer open rootStyle={drawerInset} title={panel ? `项目管理 · ${panel.title}` : '全局项目管理'} width={520} onClose={onClose} closable={!locked} maskClosable={!locked} keyboard={!locked}
    footer={<div style={{ textAlign: 'right' }}><Button disabled={locked} onClick={onClose}>关闭</Button></div>}>
    {!compatible && <Alert type="warning" role="alert" message={reloadProjects} style={{ marginBottom: 12 }} />}
    {panel && <p style={{ color: token.colorTextSecondary }}>
      {selectable ? '关联或移出只改变当前面板的展示范围。新建项目会自动加入本面板。' : '本面板自动包含全部项目。要移出个别项目，请先在面板管理中改为「指定项目」。'}
      编辑项目配置会影响所有关联面板。归档、恢复和机器人路由请前往「设置 → 自动修复 → 项目管理」。
    </p>}
    <div style={row}>
      <Button type="primary" block disabled={locked || !compatible || linking} onClick={() => edit('new')}>新建项目</Button>
      {selectable && <Button disabled={locked || !compatible || linking || !available.length}
        onClick={() => { setLinking(true); setNotice(''); setError('') }}>关联已有项目</Button>}
    </div>
    {selectable && !available.length && <p style={{ color: token.colorTextSecondary }}>已关联全部可用项目。</p>}
    {lastRequired && <p style={{ color: token.colorTextSecondary }}>移出最后一个项目前，请先关联其他项目或在面板管理中勾选「包含待分配问题」。</p>}
    {linking && selectable && <div style={{ ...row, flexWrap: 'wrap' }}>
      <Select mode="multiple" showSearch optionFilterProp="label" style={{ flex: '1 1 220px' }}
        aria-label="选择要加入面板的项目" placeholder="选择未关联的项目" value={selected} onChange={setSelection}
        options={available.map(p => ({ value: p.id, label: p.key ? `${p.name} · #${p.key}` : p.name }))} />
      <Button disabled={!selected.length || locked} onClick={() => updateScope()}>确认关联</Button>
      <Button onClick={() => { setLinking(false); setSelection([]); setError('') }}>取消</Button>
    </div>}
    {editing && compatible && <ProjectEditor project={editing === 'new' ? undefined : editing} busy={busy} error={error}
      bots={bots} botError={botError} state={state} enabled={enabled} onSave={save} onCancel={() => edit()}
      sessionBlocked={sessionBlocked} onSessionOpened={() => { onClose(); onSessionOpened?.() }} />}
    {routing && compatible && <RouteEditor bot={routing} state={state} onClose={() => setRouting(undefined)}
      onChange={next => { onChange(next); setNotice(`「${routing.name}」路由已保存，仅影响新消息。`) }} />}
    {error && !editing && <Alert type="error" role="alert" message={error} style={{ marginBottom: 10 }} />}
    {notice && <Alert type="success" role="status" message={notice} style={{ marginBottom: 10 }} />}
    {!visible.length && <p>{panel?.projectIds?.length === 0 ? '本面板仅展示待分配问题。' : '本面板暂无可显示的项目。'}</p>}
    {visible.map(p => {
      const source = p.autoFix?.localPath || p.autoFix?.repoUrl
      const status = projectStatus(p, enabled !== false)
      return <div key={p.id} style={{ ...row, flexWrap: 'wrap', padding: 12, borderRadius: token.borderRadiusLG,
        border: `1px solid ${token.colorBorderSecondary}` }}>
        <strong style={{ flex: '1 1 140px', overflowWrap: 'anywhere' }}>{p.name}{p.key && ` · ${p.key}`}</strong>
        {p.id === 'default' && <Tag>默认</Tag>}
        <Tag color={status === '已就绪' ? 'success' : undefined}>{status}</Tag>
        <Button size="small" disabled={locked || !compatible || linking} onClick={() => edit(p)}>编辑</Button>
        {selectable && <Button size="small" disabled={locked || linking || lastRequired} onClick={() => updateScope(p)}>移出面板</Button>}
        {!panel && p.id !== 'default' && <Button size="small" disabled={locked || !compatible}
          onClick={() => void save({ action: p.archived ? 'restore' : 'archive', id: p.id })}>{p.archived ? '恢复' : '归档'}</Button>}
        <div style={{ width: '100%', color: token.colorTextSecondary, fontSize: 12, overflowWrap: 'anywhere' }}>
          {p.inherited && '沿用旧配置 · '}{!compatible ? '无法读取仓库配置' : source ? `${source} · ${p.autoFix.baseBranch || '默认分支'}` : '未设置代码仓库'}
          {compatible && <div>代码保存路径：{p.autoFix.codePath || '插件默认目录'}</div>}
          {bots && compatible && <div>关联机器人：{bots.filter(b => routeForBot(state, b.id).projectIds.includes(p.id)).map(b => b.name).join('、') || '无'}</div>}
        </div>
      </div>
    })}
    {!panel && <>
    <h3>机器人路由</h3>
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
    </>}
  </Drawer>
}
