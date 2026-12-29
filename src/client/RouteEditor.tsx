import React, { useState } from 'react'
import { Alert, AutoComplete, Button, Drawer, Select, theme } from 'antd'
import { changeProjects, drawerInset, hasProjectSettings, hasRouting, projectReadError, reloadProjects, routeError, routeForBot, type Bot } from './configModel'
import type { BotRoute, ProjectState } from './types'

export async function requestProjects(options: RequestInit): Promise<ProjectState> {
  const response = await fetch('/dsh-spec-robot/projects', { ...options, mode: 'same-origin', cache: 'no-store', redirect: 'error' })
  if ([404, 405].includes(response.status)) throw new Error(projectReadError(response.status))
  const data = await response.json()
  if (!response.ok) throw new Error(data?.error || projectReadError(response.status))
  if (!hasProjectSettings(data) || !hasRouting(data) || typeof data.enabled !== 'boolean') throw new Error(reloadProjects)
  return data
}

export function routeSummary(state: ProjectState, botId: string) {
  const route = routeForBot(state, botId)
  const names = route.projectIds.map(id => {
    const project = state.projects.find(p => p.id === id)
    const inherited = !state.botRoutes?.[botId] && !state.botProjects[botId]
    return `${project?.name ?? '未知项目'}${id === route.defaultProjectId || inherited ? '（默认）' : ''}`
  })
  return [names.join('、') || '无关联 · 待分配', route.groups.length ? `${route.groups.length} 条群规则` : ''].filter(Boolean).join(' · ')
}

export default function RouteEditor({ bot, state, onClose, onChange, onSaving }: {
  bot: Bot; state: ProjectState; onClose: () => void; onChange: (state: ProjectState) => void
  onSaving?: (busy: boolean) => void
}) {
  const { token } = theme.useToken()
  const [initial] = useState(() => routeForBot(state, bot.id))
  const [draft, setDraft] = useState<BotRoute>(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const options = state.projects.filter(p => !p.archived).map(p => ({ value: p.id, label: p.key ? `${p.name} · #${p.key}` : p.name }))
  const linked = options.filter(p => draft.projectIds.includes(p.value))
  const history = (state.knownGroups?.[bot.id] ?? []).map(value => ({ value }))
  const invalid = routeError(draft)
  const row = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }
  const grid = { display: 'grid', gridTemplateColumns: 'minmax(0,1fr)', gap: 8 }
  const hint = { color: token.colorTextSecondary, fontSize: 12, lineHeight: 1.6, marginBottom: 8 }
  const updateGroup = (index: number, patch: Partial<BotRoute['groups'][number]>) => {
    setDraft({ ...draft, groups: draft.groups.map((g, i) => i === index ? { ...g, ...patch } : g) })
  }
  function close() {
    if (!busy && (draft === initial || window.confirm('放弃未保存的路由修改？'))) onClose()
  }
  async function save() {
    if (busy || invalid) return
    setBusy(true)
    onSaving?.(true)
    setError('')
    try {
      const groups = draft.groups.map(g => ({ ...g, groupId: g.groupId.trim() }))
      const next = await requestProjects({ method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'route', botId: bot.id, ...draft, groups }) })
      onChange(next)
      onClose()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '路由保存失败，请重试。')
    } finally { setBusy(false); onSaving?.(false) }
  }
  return <Drawer open rootStyle={drawerInset} title={`项目路由 · ${bot.name}`} width={512} onClose={close}
    keyboard={!busy} maskClosable={!busy} closable={!busy} footer={<>
      {error && <Alert type="error" role="alert" message={error} />}
      <div style={row}>
        <span role="status" style={{ fontSize: 12, color: token.colorWarningText }}>{invalid}</span>
        <div style={{ display: 'flex', gap: 8 }}>
          <Button disabled={busy} onClick={close}>取消</Button>
          <Button type="primary" disabled={!!invalid} loading={busy} onClick={save}>保存路由</Button>
        </div>
      </div>
    </>}>
    <div style={grid}>
      <strong>关联项目</strong>
      <Select mode="multiple" allowClear disabled={busy} aria-label="关联项目" optionFilterProp="label" placeholder="未关联项目"
        value={draft.projectIds} options={options} onChange={ids => setDraft(changeProjects(draft, ids))} />
      {!draft.projectIds.length && <Alert type="warning" message="保存后该机器人的新反馈将进入待分配，不会使用默认仓库。" />}
      <div style={hint}>保存只影响新消息。可在反馈正文中单独使用 #项目标识（如 #MALL 登录异常）指定项目。</div>
      <strong>机器人默认项目</strong>
      <Select allowClear disabled={busy || !linked.length} aria-label="机器人默认项目" options={linked}
        value={draft.defaultProjectId ?? undefined} placeholder="不指定" onChange={id => setDraft({ ...draft, defaultProjectId: id ?? null })} />
      <div style={hint}>未指定标识时，唯一候选直接归属。有多个候选时，模型会收到允许范围内（含群规则）的项目名称、标识、已保存的项目说明和反馈正文、归纳标题、摘要、问题类型，可分给一个或多个项目。收件时未匹配则回退到范围内的默认项目，否则待分配。标识无效时待分配。手动重新识别未匹配则保留原归属。</div>
      <div style={row}>
        <strong>群聊路由</strong>
        <Button size="small" disabled={busy || !linked.length} onClick={() => setDraft({ ...draft,
          groups: [...draft.groups, { groupId: '', projectIds: [] }] })}>＋ 添加规则</Button>
      </div>
      <div style={hint}>填写原始群 ID，不含 group: 前缀。规则只限制该群可选的项目，不改变白名单。未配置规则的群和私聊使用全部关联项目。</div>
      {draft.groups.map((g, i) => <div key={i} style={{ ...grid, padding: 12, borderRadius: token.borderRadiusLG, border: `1px solid ${token.colorBorderSecondary}` }}>
        <div style={row}><span>群 ID</span><Button type="link" danger size="small" disabled={busy}
          onClick={() => setDraft({ ...draft, groups: draft.groups.filter((_, j) => i !== j) })}>移除规则</Button></div>
        <AutoComplete aria-label={`规则 ${i + 1} 群 ID`} value={g.groupId} options={history} disabled={busy}
          placeholder="手填群 ID，或选择历史问题中的群" onChange={groupId => updateGroup(i, { groupId })}
          filterOption={(input, option) => option?.value.includes(input) ?? false} />
        <Select mode="multiple" aria-label={`规则 ${i + 1} 允许的项目`} optionFilterProp="label" disabled={busy}
          value={g.projectIds} options={linked} placeholder="选择该群允许的项目" onChange={projectIds => updateGroup(i, { projectIds })} />
      </div>)}
    </div>
  </Drawer>
}
