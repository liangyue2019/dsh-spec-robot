import React from 'react'
import { ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import IssuePanel from './IssuePanel'
import ConfigPanel from './ConfigPanel'
import { DirectoryContext } from './DirectoryContext'
import PanelMenu, { type PanelControls } from './PanelMenu'
import { PanelGlyph } from './PanelIcons'
import { changePanels, DEFAULT_ID, readPanels, writePanels, type Panel } from './panelModel'
import type { ClientContext, RowConfigProps, SlotProps } from './types'

/** 插件行的配置页 key：`<包名>#<行 id>`，与 cordis.patch.yml 里的行 id 对应。 */
const CONFIG_KEY = '@local/dsh-plugin-spec-robot#dsh-spec-robot'

/** 左侧栏入口图标；侧栏负责按钮与标签，这里只画图标。 */
function PanelIcon({ size = 18, active, ...controls }: SlotProps & PanelControls) {
  return (
    <><span className="spec-robot-panel-icon"
      aria-hidden
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: size,
        height: size,
        fontSize: size,
        lineHeight: 1,
        opacity: active ? 1 : 0.8,
      }}
    >
      <PanelGlyph value={controls.panel.icon} title={controls.panel.title} />
    </span>
    <PanelMenu {...controls} sidebar active={!!active} /></>
  )
}

const plugin = {
  inject: ['slots'],
  apply(ctx: ClientContext) {
    let panels = readPanels({ getItem: key => window.localStorage.getItem(key) })
    const listeners = new Set<() => void>()
    function save(id: string | null, next: Panel | null, active: boolean) {
      const updated = changePanels(panels, id, next)
      writePanels({ setItem: (key, value) => window.localStorage.setItem(key, value) }, updated)
      if (!next && active) ctx.layout?.selectPanel?.(DEFAULT_ID)
      panels = updated
      for (const refresh of listeners) refresh()
    }

    // 项目范围更新时保留主面板组件实例，避免关闭正在操作的项目抽屉。
    const subscribe = (notify: () => void) => {
      listeners.add(notify)
      return () => { listeners.delete(notify) }
    }
    function LivePanel({ id }: { id: string }) {
      const panel = React.useSyncExternalStore(subscribe, () => panels.find(item => item.id === id))
      if (!panel) return null
      return <IssuePanel ctx={ctx} panel={panel} onPanelChange={next => save(id, next, true)}
        panelMenu={<PanelMenu panel={panel} list={() => panels} save={save} />} />
    }

    // 每个插槽独立处理就绪和卸载，仅替换有变化的面板。
    function bind(slot: string, register: (controls: PanelControls) => () => void) {
      ctx.slots.inject(slot, () => {
        const mounted = new Map<string, { panel: Panel; dispose: () => void }>()
        function refresh() {
          for (const [id, entry] of mounted) {
            if (panels.includes(entry.panel) || (slot === 'main' && panels.some(p => p.id === id))) continue
            entry.dispose()
            mounted.delete(id)
          }
          for (const panel of panels) {
            if (mounted.has(panel.id)) continue
            const dispose = register({ panel, list: () => panels, save })
            mounted.set(panel.id, { panel, dispose })
          }
        }
        refresh()
        listeners.add(refresh)
        return () => {
          listeners.delete(refresh)
          for (const entry of mounted.values()) entry.dispose()
          mounted.clear()
        }
      })
    }
    bind('main', controls => ctx.slots.register(
      { name: 'main', key: controls.panel.id },
      () => <ConfigProvider locale={zhCN} theme={{ token: { colorPrimary: '#2b6cb0', borderRadius: 6 } }}>
        <DirectoryContext.Provider value={ctx}>
          <LivePanel key={controls.panel.id} id={controls.panel.id} />
        </DirectoryContext.Provider>
      </ConfigProvider>,
    ))
    bind('sidebar.panellist', controls => ctx.slots.register<SlotProps>(
      { name: 'sidebar.panellist', id: controls.panel.id, order: 30 + controls.panel.order, label: () => controls.panel.title },
      ({ size, active }) => <PanelIcon {...controls} size={size} active={active} />,
    ))

    // 插件行的配置页：出现在「Plugins → 本插件 → 该行 → 配置」。
    ctx.slots.inject('plugins.row.config', () => ctx.slots.register<RowConfigProps>(
      { name: 'plugins.row.config', key: CONFIG_KEY },
      props => <DirectoryContext.Provider value={ctx}><ConfigPanel {...props} /></DirectoryContext.Provider>,
    ))
  },
}

export default plugin
