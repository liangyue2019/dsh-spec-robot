/**
 * 插件配置页（注册到插件管理页的 `plugins.row.config`）。
 *
 * 宿主只提供数据与写入入口（`form.state` / `form.mutate`），表单本身由插件画。
 * 三个 tab 共用一份草稿、一个 revision 和一个保存入口：切换 tab 不丢改动，
 * 保存时一次提交所有 tab 的未保存字段。
 */
import React, { useEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { Button, ConfigProvider, Input, InputNumber, Switch, Tabs, Tag } from 'antd'
import BotManager from './BotManager'
import ProjectManager from './ProjectManager'
import zhCN from 'antd/locale/zh_CN'
import type { ProjectState, RowConfigProps } from './types'
import {
  asLines,
  CONFIG_GROUPS,
  hasProjectSettings,
  projectReadError,
  reloadProjects,
  projectStatus,
  parseLines,
  readPath,
  settingsOps,
  SETTINGS_TABS,
  summarizeSettingsTabs,
  validateSettings,
  valuesEqual,
} from './configModel'
import type { FieldSpec, SettingsTabKey } from './configModel'

const labelStyle: CSSProperties = {
  display: 'block',
  fontSize: 12,
  fontWeight: 500,
  marginBottom: 4,
  color: 'var(--dsw-alias-color-text-secondary, #4a5568)',
}

const hintStyle: CSSProperties = {
  display: 'block',
  marginTop: 4,
  fontSize: 12,
  color: 'var(--dsw-alias-color-text-tertiary, #8b95a5)',
}

const tabDescriptionStyle: CSSProperties = {
  margin: '0 0 14px',
  fontSize: 12,
  lineHeight: 1.6,
  color: 'var(--dsw-alias-color-text-tertiary, #8b95a5)',
}

const reloadBadgeStyle: CSSProperties = {
  marginLeft: 6,
  padding: '0 5px',
  borderRadius: 3,
  fontSize: 11,
  fontWeight: 400,
  lineHeight: '18px',
  color: '#b7791f',
  background: '#fefcbf',
}

/** 配置页自己的主题：与问题面板保持一致（本包的 antd 是随包内置的，拿不到宿主 ConfigProvider）。 */
const CONFIG_PROVIDER_PROPS = {
  locale: zhCN,
  theme: { token: { colorPrimary: '#2b6cb0', borderRadius: 6 } },
} as const

function fieldId(path: string): string {
  return `dsh-spec-robot-config-${path.replace(/\./g, '-')}`
}

/**
 * 列表字段的原生输入框：本地保留原始文本，避免每次按键都按行解析后把
 * 刚输入的换行/逗号吃掉；父层仍拿到解析后的数组用于草稿与校验。
 */
function LinesControl(props: {
  id: string
  value: unknown
  disabled: boolean
  placeholder?: string
  onChange: (value: unknown) => void
}) {
  const { id, value, disabled, placeholder, onChange } = props
  const [text, setText] = useState(() => asLines(value))
  const focused = useRef(false)

  useEffect(() => {
    // 聚焦期间不要用「解析后再拼接」的回写覆盖用户正在输入的原始文本。
    if (!focused.current) setText(asLines(value))
  }, [value])

  return (
    <Input.TextArea
      id={id}
      size="small"
      autoSize={{ minRows: 2, maxRows: 6 }}
      value={text}
      disabled={disabled}
      placeholder={placeholder}
      onFocus={() => { focused.current = true }}
      onBlur={() => {
        focused.current = false
        setText(asLines(value))
      }}
      onChange={(event) => {
        setText(event.target.value)
        onChange(parseLines(event.target.value))
      }}
    />
  )
}

/** 渲染一行配置项。 */
function Field(props: {
  field: FieldSpec
  value: unknown
  disabled: boolean
  error?: string
  onChange: (value: unknown) => void
}) {
  const { field, value, disabled, error, onChange } = props
  const id = fieldId(field.path)

  let control: ReactNode
  switch (field.type) {
    case 'switch':
      control = (
        <Switch
          id={id}
          size="small"
          checked={value === true}
          disabled={disabled}
          onChange={(checked) => onChange(checked)}
        />
      )
      break
    case 'number':
      control = (
        <InputNumber
          id={id}
          size="small"
          style={{ width: '100%' }}
          value={typeof value === 'number' ? value : null}
          disabled={disabled}
          placeholder={field.placeholder}
          onChange={onChange}
        />
      )
      break
    case 'lines':
      control = (
        <LinesControl
          id={id}
          value={value}
          disabled={disabled}
          placeholder={field.placeholder}
          onChange={onChange}
        />
      )
      break
    case 'paragraph':
      control = (
        <Input.TextArea
          id={id}
          size="small"
          autoSize={{ minRows: 3, maxRows: 8 }}
          value={typeof value === 'string' ? value : ''}
          disabled={disabled}
          placeholder={field.placeholder}
          onChange={(event) => onChange(event.target.value)}
        />
      )
      break
    case 'text':
    default:
      control = (
        <Input
          id={id}
          size="small"
          value={typeof value === 'string' ? value : ''}
          disabled={disabled}
          placeholder={field.placeholder}
          onChange={(event) => onChange(event.target.value)}
        />
      )
      break
  }

  return (
    <div style={{ marginBottom: 12 }}>
      <label htmlFor={id} style={labelStyle}>
        {field.label}
        {field.reloadRequired ? <span style={reloadBadgeStyle}>需重载</span> : null}
      </label>
      {control}
      {error ? <span style={{ ...hintStyle, color: '#c53030' }}>{error}</span> : null}
      {field.hint ? <span style={hintStyle}>{field.hint}</span> : null}
    </div>
  )
}

/** 读取已保存的项目状态；项目编辑独立于共享设置的草稿与保存动作。 */
function ProjectOverview({ disabled, enabled }: { disabled: boolean; enabled: unknown }) {
  const [state, setState] = useState<ProjectState>()
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [editing, setEditing] = useState<string | null>(null)
  useEffect(() => {
    if (editing !== null) return
    const controller = new AbortController()
    const { signal } = controller
    setState(undefined)
    setError('')
    async function load() {
      try {
        const response = await fetch('/dsh-spec-robot/projects', { signal, cache: 'no-store', mode: 'same-origin' })
        if (!response.ok) throw new Error(projectReadError(response.status))
        const data = await response.json()
        if (!hasProjectSettings(data) || typeof data.enabled !== 'boolean') {
          throw new Error(reloadProjects)
        }
        if (!signal.aborted) setState(data)
      } catch (cause) {
        if (!signal.aborted) setError(cause instanceof Error ? cause.message : '无法连接到 Host')
      }
    }
    void load()
    return () => controller.abort()
  }, [enabled, refresh, editing])

  return <section style={{ marginBottom: 16 }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <strong style={{ flex: 1 }}>项目修复状态</strong>
      <Button size="small" loading={!state && !error} onClick={() => setRefresh(n => n + 1)}>刷新</Button>
      <Button size="small" disabled={!state || disabled} onClick={() => setEditing('')}>项目管理</Button>
    </div>
    <p style={hintStyle}>显示已保存的状态。仓库、基线、测试命令和修复策略在项目中单独保存。</p>
    {error && <span role="alert">读取项目状态失败：{error}</span>}
    {state?.projects.map(project => {
      const status = projectStatus(project, state.enabled === true)
      return <div key={project.id} style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8 }}>
        <span style={{ flex: 1, overflowWrap: 'anywhere' }}>{project.name}</span>
        <Tag color={status === '已就绪' ? 'green' : 'default'}>{status}</Tag>
        {!project.archived && <Button size="small" disabled={disabled} onClick={() => setEditing(project.id)}
          aria-label={`配置${project.name}`}>配置</Button>}
      </div>
    })}
    {editing !== null && state && <ProjectManager {...state} initialProjectId={editing || undefined}
      onChange={next => setState({ ...state, ...next })} onClose={() => setEditing(null)} />}
  </section>
}

/**
 * 插件配置页：`view === 'summary'` 时给一行说明，否则渲染表单。
 * @param props 宿主传入的视图与表单句柄。
 */
export default function ConfigPanel(props: RowConfigProps) {
  const { view, form, onDirtyChange, onSavingChange } = props
  const [draft, setDraft] = useState<Record<string, unknown>>({})
  const [editingBot, setEditingBot] = useState(false)
  const [savingBot, setSavingBot] = useState(false)
  const [activeTab, setActiveTab] = useState<SettingsTabKey>('bot')
  const [status, setStatus] = useState<'idle' | 'saving' | 'ok' | 'error'>('idle')
  const [detail, setDetail] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)
  const dirtyCount = Object.keys(draft).length
  const saving = status === 'saving'

  useEffect(() => {
    onDirtyChange?.(dirtyCount > 0 || editingBot)
  }, [dirtyCount, editingBot, onDirtyChange])

  useEffect(() => {
    onSavingChange?.(saving || savingBot)
  }, [saving, savingBot, onSavingChange])

  if (view === 'summary') {
    return <span>在 DSH Spec Robot 中配置 QQ、企业微信和飞书机器人接入、问题登记和自动修复。</span>
  }
  if (!form) {
    return <span style={hintStyle}>此插件的配置暂时不可编辑（Host 未暴露可写字段）。</span>
  }

  const snapshot = form.state
  if (snapshot.status === 'loading') {
    return <span style={hintStyle}>正在读取配置…</span>
  }
  if (snapshot.status === 'unavailable') {
    return <span style={hintStyle}>当前客户端无法访问该配置命名空间。</span>
  }

  const values = snapshot.value ?? {}
  const disabled = !snapshot.writable

  /** 未改动时读宿主值，改动后读草稿。 */
  const valueOf = (path: string): unknown =>
    Object.prototype.hasOwnProperty.call(draft, path) ? draft[path] : readPath(values, path)

  // 未投影字段不渲染、不写回。
  const sections = CONFIG_GROUPS
    .map((group) => ({
      tab: group.tab,
      title: group.title,
      fields: group.fields.filter((field) => readPath(values, field.path) !== undefined),
    }))
    .filter((group) => group.fields.length > 0)

  const visiblePaths = new Set(sections.flatMap((group) => group.fields.map((field) => field.path)))

  const edit = (field: FieldSpec, value: unknown) => {
    const { path } = field
    setStatus('idle')
    setDetail('')
    const hostValue = readPath(values, path)
    setDraft((previous) => {
      const next = { ...previous }
      // 改回与宿主相同的值就撤销该字段的未保存状态。
      if (valuesEqual(value, hostValue)) delete next[path]
      else next[path] = value
      return next
    })
  }

  const dirtyPaths = CONFIG_GROUPS.flatMap((group) => group.fields)
    .map((field) => field.path)
    .filter((path) => Object.prototype.hasOwnProperty.call(draft, path))

  // 只对当前实际渲染出来的字段报错，避免 Host 未投影某字段时出现看不见的错误。
  const fieldErrors = Object.fromEntries(
    Object.entries(validateSettings(valueOf)).filter(([path]) => visiblePaths.has(path)),
  )
  const invalid = Object.keys(fieldErrors).length > 0
  const tabStates = summarizeSettingsTabs(dirtyPaths, fieldErrors)
  const firstInvalidTab = SETTINGS_TABS.find((tab) => tabStates[tab.key].invalid)?.key
  const firstErrorPath = CONFIG_GROUPS
    .flatMap((group) => group.fields)
    .map((field) => field.path)
    .find((path) => visiblePaths.has(path) && fieldErrors[path] !== undefined)

  const selectTab = (key: SettingsTabKey) => {
    setActiveTab(key)
    // 切换 tab 时从顶部开始读，避免沿用上一个 tab 的滚动位置。
    if (scrollRef.current) scrollRef.current.scrollTop = 0
  }

  const save = async () => {
    if (dirtyPaths.length === 0 || !form) return
    // 有未完成的必填项时不发请求，直接切到对应 tab，让用户看到行内错误。
    if (firstInvalidTab !== undefined) {
      selectTab(firstInvalidTab)
      // 等目标 tab 渲染完，再把第一条出错的输入框滚到视野中间并聚焦。
      if (firstErrorPath !== undefined) {
        window.setTimeout(() => {
          const input = document.getElementById(fieldId(firstErrorPath))
          input?.focus({ preventScroll: true })
          input?.scrollIntoView({ block: 'center' })
        }, 0)
      }
      return
    }
    const ops = settingsOps(values, draft)
    if (!ops.length || ops.length !== dirtyPaths.length) {
      setStatus('error')
      setDetail('可编辑字段已变化，请重新打开设置。')
      return
    }
    setStatus('saving')
    try {
      const accepted = await form.mutate(ops, snapshot.revision)
      if (accepted) {
        // 保存成功后清掉草稿，让 tab 上的未保存提示和保存按钮一起复位。
        setDraft({})
        setStatus('ok')
        const reload = CONFIG_GROUPS.some(group => group.fields.some(f => f.reloadRequired && dirtyPaths.includes(f.path)))
        setDetail(`已保存 ${ops.length} 项${reload ? '，请重载插件生效' : ''}`)
      } else {
        setStatus('error')
        setDetail('Host 拒绝了这次写入，请检查取值')
      }
    } catch (error) {
      setStatus('error')
      setDetail(error instanceof Error ? error.message : String(error))
    }
  }

  const discard = () => {
    setDraft({})
    setStatus('idle')
    setDetail('')
  }

  const tabItems = SETTINGS_TABS.map((tab) => {
    const state = tabStates[tab.key]
    const indicatorColor = state.invalid ? '#c53030' : state.dirty > 0 ? '#d97706' : undefined
    const groups = sections.filter((group) => group.tab === tab.key)
    return {
      key: tab.key,
      label: (
        <span
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          aria-label={state.invalid
            ? `${tab.label}，有未完成的必填项`
            : state.dirty > 0 ? `${tab.label}，${state.dirty} 项未保存` : tab.label}
          title={state.invalid
            ? '有未完成的必填项'
            : state.dirty > 0 ? `${state.dirty} 项未保存` : undefined}
        >
          {tab.label}
          {indicatorColor ? (
            <span
              aria-hidden
              style={{
                display: 'inline-block',
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: indicatorColor,
              }}
            />
          ) : null}
        </span>
      ),
      children: (
        <>
          <p style={tabDescriptionStyle}>{tab.description}</p>
          {tab.key === 'bot' ? (
            <BotManager active={activeTab === 'bot'} disabled={disabled || saving}
              onEditing={setEditingBot} onSaving={setSavingBot} />
          ) : groups.length === 0 ? (
            <p style={hintStyle}>当前分组没有可在线修改的字段。</p>
          ) : null}
          {groups.map((group) => (
            <section key={group.title} style={{ marginBottom: 20 }}>
              <h4 style={{ margin: '0 0 10px', fontSize: 13, fontWeight: 600, color: 'var(--dsw-alias-color-text-primary, #1a202c)' }}>
                {group.title}
              </h4>
              {group.fields.map((field) => (
                <Field key={field.path}
                  field={field}
                  value={valueOf(field.path)}
                  disabled={disabled || saving}
                  error={fieldErrors[field.path]}
                  onChange={(value) => edit(field, value)}
                />
              ))}
            </section>
          ))}
          {tab.key === 'autofix' && activeTab === 'autofix' && <ProjectOverview
            enabled={readPath(values, 'autoFix.enabled')} disabled={disabled || saving} />}
        </>
      ),
    }
  })

  return (
    <ConfigProvider {...CONFIG_PROVIDER_PROPS}>
      <div style={{ fontSize: 13, lineHeight: 1.5, display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
        <div ref={scrollRef} style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
          {sections.length === 0 ? (
            <p style={hintStyle}>Host 没有投影出任何可在线的字段。请确认插件已重载、且该行的 Config 声明了 .volatile() 字段。</p>
          ) : null}
          <Tabs
              activeKey={activeTab}
              size="small"
              animated={false}
              tabBarStyle={{
                position: 'sticky',
                top: 0,
                zIndex: 4,
                marginBottom: 12,
                background: '#ffffff',
              }}
              items={tabItems}
              onChange={(key) => selectTab(key as SettingsTabKey)}
          />
        </div>

        <div
          style={{
            flexShrink: 0,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '8px 12px',
            marginTop: 4,
            padding: '12px 0 14px',
            borderTop: '1px solid #edf2f7',
            background: '#ffffff',
          }}
        >
          <Button
            type="primary"
            size="small"
            disabled={disabled || saving || savingBot || dirtyPaths.length === 0}
            onClick={() => { void save() }}
          >
            {status === 'saving' ? '保存中…' : `保存共享设置${dirtyPaths.length > 0 ? `（${dirtyPaths.length}）` : ''}`}
          </Button>
          <Button size="small" disabled={status === 'saving' || dirtyPaths.length === 0} onClick={discard}>
            撤销
          </Button>
          {invalid ? (
            <span role="alert" style={{ fontSize: 12, color: '#c53030' }}>
              有未完成的必填项
              {firstInvalidTab
                ? `，保存时会定位到「${SETTINGS_TABS.find((tab) => tab.key === firstInvalidTab)?.label}」`
                : ''}
            </span>
          ) : detail ? (
            <span style={{ fontSize: 12, color: status === 'error' ? '#c53030' : '#2f855a' }}>{detail}</span>
          ) : (
            <span style={{ ...hintStyle, marginTop: 0 }}>共享设置需另行保存。</span>
          )}
        </div>
      </div>
    </ConfigProvider>
  )
}
