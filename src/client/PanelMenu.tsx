import React, { useState } from 'react'
import { Button, Dropdown } from 'antd'
import { DEFAULT_ID, type Panel, type PanelAction } from './panelModel'
import PanelDialog from './PanelDialog'

export interface PanelControls {
  panel: Panel
  list: () => Panel[]
  save: (id: string | null, next: Panel | null, active: boolean) => void
}

// 仅锚定包含本插件图标的导航按钮，不查找宿主类名或向宿主节点插入 DOM。
const style = `
  [data-sidebar-scrollport] .spec-robot-panel-initial { display:none }
  [data-sidebar-scrollport] :is(button,[role=button],a):has(.spec-robot-panel-icon) {
    position: relative; padding-inline-end: 62px;
  }
  .spec-robot-panel-more {
    position:absolute; inset-inline-end:32px; top:50%; transform:translateY(-50%);
    display:none; align-items:center; justify-content:center; width:26px; height:26px;
    border-radius:6px; color:inherit; font: bold 16px/1 system-ui; letter-spacing:1px;
    cursor:pointer; opacity:0; pointer-events:none; z-index:1;
  }
  [data-sidebar-scrollport] .spec-robot-panel-more { display:inline-flex }
  :is(button,[role=button],a):is(:hover,:focus-within) .spec-robot-panel-more,
  .spec-robot-panel-more:is(:focus-visible,[aria-expanded=true]) { opacity:1; pointer-events:auto }
  .spec-robot-panel-more:hover { background:color-mix(in srgb,currentColor 10%,transparent) }
  @media (hover:none) { .spec-robot-panel-more { opacity:1; pointer-events:auto } }
`

export default function PanelMenu({ panel, list, save, sidebar, active = true }: PanelControls & {
  sidebar?: boolean; active?: boolean
}) {
  const [action, setAction] = useState<PanelAction>()
  const [open, setOpen] = useState(false)
  const label = `管理面板：${panel.title}`
  return <span onPointerDown={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()}
    onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()} onKeyUp={e => e.stopPropagation()}>
    {sidebar && <style>{style}</style>}
    <Dropdown trigger={['click']} placement={sidebar ? 'bottomLeft' : 'bottomRight'} open={open}
      autoFocus onOpenChange={setOpen} menu={{ items: [
        { key: 'create', label: '新增面板' },
        { key: 'edit', label: '编辑面板' },
        { type: 'divider' },
        { key: 'delete', label: '删除面板', danger: true, disabled: panel.id === DEFAULT_ID },
      ], onClick: ({ key, domEvent }) => {
        domEvent.stopPropagation()
        setOpen(false)
        setAction(key as PanelAction)
      } }}>
      {sidebar ? <span className="spec-robot-panel-more" role="button" tabIndex={0} title={label}
        aria-label={label} aria-haspopup="menu" aria-expanded={open} onKeyDown={e => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(true) }
          if (e.key === 'Escape') setOpen(false)
        }}>···</span> : <Button size="small" aria-label={label}>面板管理</Button>}
    </Dropdown>
    {action && <PanelDialog panel={panel} panels={list()} action={action} onClose={() => setAction(undefined)}
      onSubmit={next => { save(action === 'create' ? null : panel.id, next, active); setAction(undefined) }} />}
  </span>
}
