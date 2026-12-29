import React, { useEffect, useState } from 'react'
import { Button, Input, Select, Switch, Tag, theme } from 'antd'
import { botDraft, botSave } from './configModel'
import type { Bot } from './configModel'
import type { ChannelDiagnostic, ProjectState } from './types'
import RouteEditor, { requestProjects, routeSummary } from './RouteEditor'
import { botStatusLabel, diagnosticCards, platformLabel } from './pipelineView'

const route = '/dsh-spec-robot/bots'
const groupIds = { qq: 'group_openid', wecom: 'chatid', feishu: 'chat_id' }
type ManagedBot = Bot & { diagnostic?: ChannelDiagnostic }
type List = { bots: ManagedBot[]; managed: boolean }
type Action = ReturnType<typeof botSave> | { action: 'delete' | 'reconnect' | 'toggle'; id: string; enabled?: boolean }

function BotActivity({ bot }: { bot: ManagedBot }) {
  const { token } = theme.useToken()
  const data = bot.diagnostic
  if (!data || data.botId !== bot.id || data.platform !== bot.platform) {
    return <p role="status">运行数据不可用，请重载插件后刷新。</p>
  }
  const [card] = diagnosticCards([data])
  const abnormal = ['error', 'disconnected', 'closed', 'stopped', 'unsupported'].includes(bot.status)
  return (
    <div style={{ fontSize: 12, lineHeight: 1.7, marginBottom: 10 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', textAlign: 'center',
        background: token.colorFillAlter, padding: '6px 0', borderRadius: token.borderRadius, marginBottom: 6 }}>
        {card.metrics.map(({ label, value }) => (
          <div key={label}>
            <div style={{ color: token.colorTextSecondary }}>{label}</div>
            <strong style={{ fontSize: 16, fontVariantNumeric: 'tabular-nums',
              color: label === '回复失败' && value > 0 ? token.colorErrorText : token.colorText }}>{value}</strong>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', columnGap: 16, flexWrap: 'wrap', color: token.colorTextSecondary }}>
        <span>最近收件：{card.lastReceived}</span>
        <span>最近回复：{card.lastReply}</span>
      </div>
      {(abnormal || card.error) && <div role="status" style={{ color: abnormal ? token.colorErrorText : token.colorWarningText }}>
        {card.error || '未收到具体错误信息，请检查网络和账号配置。'}
      </div>}
      <details style={{ marginTop: 4 }}>
        <summary style={{ cursor: 'pointer', color: token.colorLink }}>运行诊断</summary>
        {card.lines.map(line => <div key={line}>{line}</div>)}
        <div style={{ color: token.colorTextSecondary }}>手动重连或重载后重新计数。收件为零只表示未收到消息回调。</div>
      </details>
    </div>
  )
}

export default function BotManager({ active, disabled, onEditing, onSaving }: {
  active: boolean; disabled: boolean; onEditing: (value: boolean) => void; onSaving: (value: boolean) => void
}) {
  const [list, setList] = useState<List>()
  const [draft, setDraft] = useState<ReturnType<typeof botDraft>>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState<{ id: string; text: string }>()
  const [stale, setStale] = useState(false)
  const [projects, setProjects] = useState<ProjectState>()
  const [routing, setRouting] = useState<Bot>()
  const [routingError, setRoutingError] = useState('')

  useEffect(() => {
    if (!active || routing) return
    const controller = new AbortController()
    const { signal } = controller
    setProjects(undefined)
    setRoutingError('')
    void requestProjects({ signal }).then(data => {
      if (!signal.aborted) setProjects(data)
    }, cause => {
      if (!signal.aborted) setRoutingError(cause instanceof Error ? cause.message : '请重新打开设置。')
    })
    return () => controller.abort()
  }, [active, routing])

  // 写入时取消在途轮询，防止旧响应覆盖成功结果。轮询不修改表单草稿。
  useEffect(() => {
    if (!active || busy) return
    const controller = new AbortController()
    const { signal } = controller
    let timer: number | undefined
    async function poll() {
      try {
        const response = await fetch(route, { signal, cache: 'no-store', mode: 'same-origin' })
        const data = await response.json()
        if (!response.ok || !Array.isArray(data?.bots)) throw new Error()
        if (!signal.aborted) { setList(data); setStale(false) }
      } catch {
        if (!signal.aborted) setStale(true)
      } finally {
        if (!signal.aborted) timer = window.setTimeout(poll, 5000)
      }
    }
    void poll()
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [busy, active])

  function edit(next?: ReturnType<typeof botDraft>) {
    setDraft(next)
    setFeedback(undefined)
    onEditing(!!next)
    setError('')
  }

  const locked = disabled || busy || stale || !!routing
  async function submit(action: Action) {
    if (locked) return
    setBusy(true)
    setFeedback(action.action === 'save' ? undefined : { id: action.id, text: action.action === 'reconnect' ? '正在重连…' : '正在处理…' })
    onSaving(true)
    setError('')
    try {
      const response = await fetch(route, {
        method: 'POST', cache: 'no-store', mode: 'same-origin', redirect: 'error',
        headers: { 'content-type': 'application/json' }, body: JSON.stringify(action),
      })
      const data = await response.json()
      if (!response.ok) {
        setError(typeof data?.error === 'string' ? data.error : `机器人操作失败（HTTP ${response.status}）`)
        return
      }
      if (!Array.isArray(data?.bots)) throw new Error()
      setList(data)
      edit()
      if (action.action === 'reconnect' || action.action === 'toggle') {
        setFeedback({ id: action.id, text: action.action === 'reconnect' ? '已请求重连' : action.enabled ? '已启用' : '已停用' })
      }
    } catch {
      setError('未能确认操作结果，请检查连接和机器人列表后再试。')
    } finally {
      setBusy(false)
      onSaving(false)
    }
  }

  const original = draft?.id ? list?.bots.find(bot => bot.id === draft.id) : undefined
  const keepSecret = original?.configured && draft?.accountId.trim() === original.accountId
  const row: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }
  return (
    <section style={{ marginBottom: 20, display: 'grid', gap: 10, gridTemplateColumns: 'minmax(0, 1fr)' }}>
      {routingError && <span role="alert">项目路由读取失败：{routingError}</span>}
      {routing && projects && <RouteEditor bot={routing} state={projects} onSaving={onSaving}
        onClose={() => { setRouting(undefined); onEditing(false) }}
        onChange={next => { setProjects(next); setFeedback({ id: routing.id, text: '路由已保存，仅影响新消息。' }) }} />}
      {stale ? <span role="alert">无法读取机器人列表，状态可能已过期，正在重试。</span>
        : !list ? <span>正在读取机器人列表…</span> : null}
      {list && <div style={{ fontSize: 12 }}>{list.managed
        ? '以此列表为准，旧渠道配置不再生效。'
        : '当前显示旧渠道配置。首次修改列表后，所有机器人改由此处管理，旧渠道配置不再生效。'}</div>}
      {draft ? <>
        <strong>{draft.id ? '编辑机器人' : '添加机器人'}</strong>
        <label>名称<Input disabled={locked} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></label>
        <Select aria-label="机器人平台" style={{ width: '100%' }} disabled={locked || !!draft.id} value={draft.platform}
          options={Object.keys(groupIds).map(value => ({ value, label: platformLabel(value) }))}
          onChange={platform => setDraft({ ...draft, platform, secret: '', accountId: '', groups: '' })} />
        <label>{draft.platform === 'wecom' ? 'Bot ID' : 'App ID'}
          <Input disabled={locked} value={draft.accountId} onChange={e => setDraft({ ...draft, accountId: e.target.value })} />
        </label>
        <label>{draft.platform === 'wecom' ? 'Secret' : 'App Secret'}
          <Input.Password disabled={locked} autoComplete="new-password" visibilityToggle={false}
            placeholder={keepSecret ? '已配置，留空保留原密钥' : '请输入密钥'} value={draft.secret}
            onChange={e => setDraft({ ...draft, secret: e.target.value })} />
        </label>
        <label>群白名单（每行一个 {groupIds[draft.platform]}，留空不限制）
          <Input.TextArea disabled={locked} rows={2} value={draft.groups} onChange={e => setDraft({ ...draft, groups: e.target.value })} />
        </label>
        <div style={row}>
          <Switch aria-label="允许私聊" disabled={locked} checked={draft.respondToC2C} onChange={respondToC2C => setDraft({ ...draft, respondToC2C })} />允许私聊
          <Switch aria-label="启用机器人" disabled={locked} checked={draft.enabled} onChange={enabled => setDraft({ ...draft, enabled })} />启用机器人
        </div>
        <div style={row}>
          <Button type="primary" loading={busy} disabled={locked} onClick={() => void submit(botSave(draft))}>保存机器人</Button>
          <Button disabled={busy} onClick={() => edit()}>取消</Button>
        </div>
      </> : list && <>
        <div style={row}>
          <strong style={{ flex: 1 }}>机器人管理（{list.bots.length}）</strong>
          <Button size="small" type="primary" disabled={locked} onClick={() => edit(botDraft())}>＋ 添加机器人</Button>
        </div>
        {list.bots.map(bot => (
          <section key={bot.id} style={{ padding: 10, border: '1px solid var(--dsw-alias-color-border-default, #8885)', borderRadius: 6, overflowWrap: 'anywhere' }}>
            <div style={row}>
              <strong style={{ flex: 1 }}>{bot.name}</strong>
              {bot.name.trim().toLowerCase() !== platformLabel(bot.platform).toLowerCase() && <Tag>{platformLabel(bot.platform)}</Tag>}
              <Tag color={bot.status === 'ready' ? 'success' : bot.enabled ? 'warning' : 'default'}>{botStatusLabel(bot.status)}</Tag>
            </div>
            <div style={{ margin: '4px 0 8px', fontSize: 12 }}>{bot.platform === 'wecom' ? 'Bot ID' : 'App ID'}：{bot.accountId ? `${bot.accountId.slice(0, 4)}••••` : '未填写账号'}</div>
            {projects && <div style={{ fontSize: 12, marginBottom: 8 }}>关联项目：{routeSummary(projects, bot.id)}</div>}
            <BotActivity bot={bot} />
            <div style={row}>
              <Button size="small" disabled={locked} onClick={() => edit(botDraft(bot))}>编辑</Button>
              <Button size="small" disabled={locked || !projects} onClick={() => { setError(''); setFeedback(undefined); setRouting(bot); onEditing(true) }}>项目路由</Button>
              <Button size="small" disabled={locked} onClick={() => void submit({ action: 'toggle', id: bot.id, enabled: !bot.enabled })}>{bot.enabled ? '停用' : '启用'}</Button>
              <Button size="small" disabled={locked || !bot.enabled || !bot.configured} onClick={() => void submit({ action: 'reconnect', id: bot.id })}>重连</Button>
              <Button size="small" danger disabled={locked} onClick={() => {
                if (window.confirm(`确认删除机器人「${bot.name}」？历史问题将保留。`)) void submit({ action: 'delete', id: bot.id })
              }}>删除</Button>
            </div>
            {feedback?.id === bot.id && <div role={error ? 'alert' : 'status'}>{error || feedback.text}</div>}
          </section>
        ))}
      </>}
      {error && !feedback && <div role="alert">{error}</div>}
    </section>
  )
}
