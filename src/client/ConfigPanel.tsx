/**
 * 插件配置页（注册到插件管理页的 `plugins.row.config`）。
 *
 * 宿主只提供数据与写入入口（`form.state` / `form.mutate`），表单本身由插件画。
 * 三个 tab 共用一份草稿、一个 revision 和一个保存入口：切换 tab 不丢改动，
 * 保存时一次提交所有 tab 的未保存字段。
 */
import React, { useEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { Button, ConfigProvider, Input, InputNumber, Select, Switch, Tabs } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import type { RowConfigProps } from './types'
import {
  asLines,
  CONFIG_GROUPS,
  isFieldVisible,
  parseLines,
  readPath,
  settingsOps,
  settingsValues,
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
    case 'select':
      control = (
        <Select
          id={id}
          size="small"
          style={{ width: '100%' }}
          value={typeof value === 'string' ? value : undefined}
          options={field.options}
          disabled={disabled}
          placeholder={field.placeholder}
          onChange={(next) => onChange(next)}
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
          onChange={(next) => onChange(next ?? undefined)}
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
    case 'secret':
      control = (
        <Input.Password
          id={id}
          autoComplete="new-password"
          visibilityToggle={false}
          size="small"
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

/**
 * 插件配置页：`view === 'summary'` 时给一行说明，否则渲染表单。
 * @param props 宿主传入的视图与表单句柄。
 */
export default function ConfigPanel(props: RowConfigProps) {
  const { view, form, onDirtyChange, onSavingChange } = props
  const [draft, setDraft] = useState<Record<string, unknown>>({})
  const [configured, setConfigured] = useState<Record<string, boolean>>({})
  const ready = view === 'page' && form?.state.status === 'ready'
  useEffect(() => {
    if (!ready) return
    const controller = new AbortController()
    void fetch('/dsh-spec-robot/credential-state', { cache: 'no-store', signal: controller.signal })
      .then(response => response.ok ? response.json() : {})
      .then(state => { if (!controller.signal.aborted) setConfigured(state ?? {}) })
      .catch(() => { if (!controller.signal.aborted) setConfigured({}) })
    return () => controller.abort()
  }, [ready, form?.state.revision])
  const [activeTab, setActiveTab] = useState<SettingsTabKey>('bot')
  const [status, setStatus] = useState<'idle' | 'saving' | 'ok' | 'error'>('idle')
  const [detail, setDetail] = useState('')
  const [probe, setProbe] = useState<{ state: 'idle' | 'running' | 'ok' | 'fail'; text: string }>({ state: 'idle', text: '' })
  const scrollRef = useRef<HTMLDivElement>(null)
  const probeRequest = useRef(0)
  const dirtyCount = Object.keys(draft).length
  const saving = status === 'saving'

  useEffect(() => {
    onDirtyChange?.(dirtyCount > 0)
  }, [dirtyCount, onDirtyChange])

  useEffect(() => {
    onSavingChange?.(saving)
  }, [saving, onSavingChange])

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

  const values = settingsValues(snapshot.value ?? {})
  const disabled = !snapshot.writable

  /** 未改动时读宿主值，改动后读草稿。 */
  const valueOf = (path: string): unknown =>
    Object.prototype.hasOwnProperty.call(draft, path) ? draft[path] : readPath(values, path)

  // 除配对的只写密钥槽位外，未投影字段不渲染、不写回。
  // visibleWhen 只是条件展示，按草稿值实时判断（改了「版本来源」后 Tag 正则立即出现/隐藏）。
  const sections = CONFIG_GROUPS
    .map((group) => ({
      tab: group.tab,
      title: group.title,
      fields: group.fields.filter((field) => (
        readPath(values, field.path) !== undefined
        && isFieldVisible(field, valueOf)
      )),
    }))
    .filter((group) => group.fields.length > 0)

  const visiblePaths = new Set(sections.flatMap((group) => group.fields.map((field) => field.path)))

  const edit = (field: FieldSpec, value: unknown) => {
    const { path } = field
    setStatus('idle')
    setDetail('')
    // 地址或版本配置变了，旧的「测试连接」结果就不再对应当前输入。
    if (['autoFix.repoUrl', 'autoFix.baseBranch', 'autoFix.deployRef', 'autoFix.tagPattern'].includes(path)) {
      probeRequest.current += 1
      setProbe({ state: 'idle', text: '' })
    }
    const hostValue = readPath(values, path)
    setDraft((previous) => {
      const next = { ...previous }
      // 改回与宿主相同的值就撤销该字段的未保存状态。
      if (valuesEqual(value, hostValue) || (field.type === 'secret' && !String(value).trim())) delete next[path]
      else next[path] = value
      return next
    })
  }

  const dirtyPaths = CONFIG_GROUPS.flatMap((group) => group.fields)
    .map((field) => field.path)
    .filter((path) => Object.prototype.hasOwnProperty.call(draft, path))

  // 条件必填：启用自动修复流水线时仓库地址不能为空；选「按 tag 正则」时正则不能为空。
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
  const repoUrl = valueOf('autoFix.repoUrl')
  const tagPattern = valueOf('autoFix.tagPattern')
  const repoUrlFilled = typeof repoUrl === 'string' && repoUrl.trim().length > 0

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
      setDetail(CONFIG_GROUPS.some(group => group.fields.some(f => f.type === 'secret' && dirtyPaths.includes(f.path)))
        ? '密钥保存请求失败，请检查连接后重新打开设置确认。'
        : error instanceof Error ? error.message : String(error))
    }
  }

  const discard = () => {
    probeRequest.current += 1
    setProbe({ state: 'idle', text: '' })
    setDraft({})
    setStatus('idle')
    setDetail('')
  }

  /** 用草稿里的地址探测远端仓库（Host 侧跑 git ls-remote，只读）。 */
  const testRepo = async () => {
    if (!repoUrlFilled) return
    const request = ++probeRequest.current
    setProbe({ state: 'running', text: '正在测试…' })
    try {
      const response = await fetch('/dsh-spec-robot/autofix/check', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          repoUrl: String(repoUrl).trim(),
          baseBranch: typeof valueOf('autoFix.baseBranch') === 'string' ? valueOf('autoFix.baseBranch') : '',
          deployRef: typeof valueOf('autoFix.deployRef') === 'string' ? valueOf('autoFix.deployRef') : 'latest-tag',
          tagPattern: typeof tagPattern === 'string' ? tagPattern : '',
        }),
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const data = await response.json() as { ok?: boolean; message?: string }
      if (request !== probeRequest.current) return
      setProbe({ state: data.ok === true ? 'ok' : 'fail', text: data.message ?? '' })
    } catch (error) {
      if (request !== probeRequest.current) return
      setProbe({ state: 'fail', text: error instanceof Error ? error.message : String(error) })
    }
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
          {groups.length === 0 ? (
            <p style={hintStyle}>当前分组没有可在线修改的字段。</p>
          ) : null}
          {groups.map((group) => (
            <section key={group.title} style={{ marginBottom: 20 }}>
              <h4 style={{ margin: '0 0 10px', fontSize: 13, fontWeight: 600, color: 'var(--dsw-alias-color-text-primary, #1a202c)' }}>
                {group.title}
              </h4>
              {group.fields.map((field) => (
                <React.Fragment key={field.path}>
                  <Field
                    field={field.type === 'secret' ? {
                      ...field,
                      placeholder: configured[field.path] === true ? '已配置 · 输入新密钥可替换' : field.placeholder,
                      hint: `留空保留现有密钥。${field.hint ?? ''}`,
                    } : field}
                    value={valueOf(field.path)}
                    disabled={disabled || status === 'saving'}
                    error={fieldErrors[field.path]}
                    onChange={(value) => edit(field, value)}
                  />
                  {field.path === 'autoFix.repoUrl' && repoUrlFilled ? (
                    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, margin: '-6px 0 14px' }}>
                      <Button
                        size="small"
                        loading={probe.state === 'running'}
                        disabled={probe.state === 'running'}
                        onClick={() => { void testRepo() }}
                      >
                        测试连接
                      </Button>
                      {probe.text ? (
                        <span
                          style={{
                            fontSize: 12,
                            color: probe.state === 'ok' ? '#2f855a' : probe.state === 'fail' ? '#c53030' : '#8b95a5',
                          }}
                        >
                          {probe.text}
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                </React.Fragment>
              ))}
            </section>
          ))}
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
          ) : (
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
          )}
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
            disabled={disabled || status === 'saving' || dirtyPaths.length === 0}
            onClick={() => { void save() }}
          >
            {status === 'saving' ? '保存中…' : `保存${dirtyPaths.length > 0 ? `（${dirtyPaths.length}）` : ''}`}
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
            <span style={{ ...hintStyle, marginTop: 0 }}>修改会先保留为草稿；点击保存后生效。</span>
          )}
        </div>
      </div>
    </ConfigProvider>
  )
}
