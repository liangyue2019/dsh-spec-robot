import React, { useEffect, useState } from 'react'
import { Alert, Button, Checkbox, Input, InputNumber, Modal, Radio, Select, theme } from 'antd'
import { DEFAULT_ID, panelError, type Panel, type PanelAction } from './panelModel'
import { IconPicker } from './PanelIcons'
import type { Project } from './types'

const field = { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 5 }

export default function PanelDialog({ panel, action, panels, onClose, onSubmit }: {
  panel: Panel; action: PanelAction; panels: Panel[]
  onClose: () => void; onSubmit: (next: Panel | null) => void
}) {
  const { token } = theme.useToken()
  const creating = action === 'create'
  const deleting = action === 'delete'
  const protectedPanel = deleting && panel.id === DEFAULT_ID
  const [draft, setDraft] = useState<Panel>(() => creating ? {
    id: `${DEFAULT_ID}-${crypto.randomUUID()}`, title: '', pageTitle: '', icon: '',
    order: Math.min(99, panel.order + 1), projectIds: null, includeUnassigned: false,
  } : panel)
  const [selection, setSelection] = useState<string[]>(creating ? [] : panel.projectIds ?? [])
  const [options, setOptions] = useState<{ value: string; label: string }[]>()
  const [loadError, setLoadError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [error, setError] = useState('')
  const [touched, setTouched] = useState(false)
  const all = draft.projectIds === null
  const next = { ...draft, title: draft.title.trim(), pageTitle: draft.pageTitle.trim() }
  const invalid = deleting ? '' : panelError(next, panels)

  useEffect(() => {
    if (deleting || all) return
    const request = new AbortController()
    const { signal } = request
    setLoadError(false)
    setOptions(undefined)
    async function load() {
      try {
        const response = await fetch('/dsh-spec-robot/projects', { signal, mode: 'same-origin', cache: 'no-store', redirect: 'error' })
        if (!response.ok) throw new Error()
        const data = await response.json()
        if (!Array.isArray(data?.projects)) throw new Error()
        if (!signal.aborted) setOptions(data.projects.map((p: Project) => ({
          value: p.id, label: `${p.name}${p.key ? ` · #${p.key}` : ''}${p.archived ? '（已归档）' : ''}`,
        })))
      } catch {
        if (!signal.aborted) setLoadError(true)
      }
    }
    void load()
    return () => request.abort()
  }, [deleting, all, attempt])

  function change(patch: Partial<Panel>) {
    setError('')
    setDraft(current => ({ ...current, ...patch }))
  }
  function submit() {
    if (invalid || protectedPanel) return
    try { onSubmit(deleting ? null : next) }
    catch (cause) { setError(cause instanceof Error ? cause.message : '面板未保存，请重试。') }
  }

  return <Modal open centered width={480} title={creating ? '新增面板' : deleting ? '删除面板' : '编辑面板'}
    onCancel={onClose} onOk={submit} cancelText="取消" okText={deleting ? '确认删除' : creating ? '创建面板' : '保存修改'}
    okButtonProps={{ danger: deleting, disabled: !!invalid || protectedPanel }} maskClosable={false}
    styles={{ body: { maxHeight: '65vh', overflowY: 'auto', overflowWrap: 'anywhere' } }}>
    {deleting ? <p>{protectedPanel ? '默认面板不能删除。' : `确认删除「${panel.title}」？只移除此面板，不会删除项目、问题或代码。`}</p> :
      <div style={{ ...field, gap: 14, padding: 4 }}>
        <label style={field}>侧边栏标题
          <Input autoFocus required maxLength={32} value={draft.title} placeholder="例如：商城反馈" onBlur={() => setTouched(true)}
            onChange={event => change({ title: event.target.value })} />
        </label>
        <label style={field}>页面标题（可选）
          <Input maxLength={64} value={draft.pageTitle} placeholder="留空时与侧边栏标题一致" onChange={event => change({ pageTitle: event.target.value })} />
        </label>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div style={field}>图标（可选）
            <IconPicker value={draft.icon} onChange={icon => change({ icon })} />
            {!draft.icon && <span style={{ fontSize: 12, color: token.colorTextSecondary }}>留空时，折叠侧栏显示标题首字。</span>}
          </div>
          <div style={field}>顺序（数字越小越靠前）
            <InputNumber aria-label="面板顺序" min={0} max={99} precision={0} style={{ width: '100%' }}
              value={draft.order} onChange={value => change({ order: value ?? 0 })} />
          </div>
        </div>
        <div style={field}>展示项目
          <Radio.Group aria-label="展示项目" value={all ? 'all' : 'selected'}
            onChange={event => change({ projectIds: event.target.value === 'all' ? null : selection })}>
            <Radio value="all">全部项目</Radio><Radio value="selected">指定项目</Radio>
          </Radio.Group>
          {all ? <span style={{ fontSize: 12, color: token.colorTextSecondary }}>自动包括今后新增的项目。</span> : <>
            <Select mode="multiple" aria-label="选择项目" placeholder="选择一个或多个项目" optionFilterProp="label"
              options={options} value={selection} loading={!options && !loadError} disabled={!options} allowClear
              onChange={ids => { setSelection(ids); change({ projectIds: ids }) }} />
            {loadError && <Alert type="warning" message="无法读取项目列表，已保留原选择。"
              action={<Button size="small" onClick={() => setAttempt(n => n + 1)}>重试</Button>} />}
          </>}
        </div>
        <Checkbox checked={draft.includeUnassigned} onChange={event => change({ includeUnassigned: event.target.checked })}>
          {!all && !selection.length ? '仅显示待分配问题' : '包含待分配问题'}
        </Checkbox>
        {invalid && (touched || draft.title) && <span role="alert" style={{ color: token.colorErrorText }}>{invalid}</span>}
      </div>}
    {error && <Alert type="error" role="alert" message={error} />}
  </Modal>
}
