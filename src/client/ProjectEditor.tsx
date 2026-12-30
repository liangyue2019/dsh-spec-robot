import React, { useContext, useEffect, useRef, useState } from 'react'
import { Alert, Button, Drawer, Input, InputNumber, Select, Switch, theme } from 'antd'
import type { Project, ProjectAutoFix, ProjectState } from './types'
import { applyDescription, descriptionSource, drawerInset, openEnvironmentSession, pickProjectDirectory, projectLayoutMode, projectReadError, relatedBots, type Bot } from './configModel'
import { DirectoryContext } from './DirectoryContext'
import { platformLabel } from './pipelineView'

type Draft = Pick<Project, 'name' | 'key' | 'description' | 'autoFix'> & { botIds?: string[] }
export type ProjectSave = Draft & ({ action: 'create' } | { action: 'edit'; id: string; migrateLayout?: true })
type Probe = { state: 'running' | 'success' | 'error'; message: string }

function draftOf(project?: Project): Draft {
  const autoFix: ProjectAutoFix = {
    enabled: false, repoUrl: '', localPath: '', baseBranch: '', deployRef: 'latest-commit', tagPattern: '',
    autoAnalyze: 'all', sddMode: 'auto', testCommand: '', testTimeoutSec: 600, prMode: 'compare-link',
    ...project?.autoFix,
  }
  // 旧版默认项目可能直接将本地 Git 路径填在仓库地址中。
  if (project?.inherited && /^(?:[a-z]:[\\/]|\/|\\\\)/i.test(autoFix.repoUrl)) {
    autoFix.localPath ||= autoFix.repoUrl
    autoFix.repoUrl = ''
  }
  return { name: project?.name ?? '', key: project?.key ?? '', description: project?.description ?? '', autoFix }
}

const pair = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))', gap: 12 }
const field = { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 4, alignContent: 'start' }
const row = { display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'space-between' }

export default function ProjectEditor({ project, bots, botError, state, busy: saving, enabled, error, onSave, onCancel, onSessionOpened, sessionBlocked }: {
  sessionBlocked?: boolean
  bots?: Bot[]; botError: boolean; state: ProjectState
  project?: Project; busy: boolean; enabled?: boolean; error: string
  onSave: (action: ProjectSave) => void; onCancel: () => void; onSessionOpened?: () => void
}) {
  const { token } = theme.useToken()
  const muted = { color: token.colorTextSecondary, fontSize: 12, lineHeight: 1.6 }
  const [initial] = useState(() => draftOf(project))
  const [draft, setDraft] = useState(initial)
  const ctx = useContext(DirectoryContext)
  const [picking, setPicking] = useState<'localPath' | 'codePath'>()
  const [pickError, setPickError] = useState('')
  const picker = useRef<symbol>()
  const [probe, setProbe] = useState<Probe>()
  const request = useRef<AbortController>()
  const generation = useRef<AbortController>()
  const [generationStatus, setGenerationStatus] = useState<Probe>()
  const generating = generationStatus?.state === 'running'
  const planning = useRef<AbortController>()
  const [opening, setOpening] = useState(false)
  const [sessionError, setSessionError] = useState('')
  const busy = saving || opening
  useEffect(() => () => { picker.current = undefined; request.current?.abort(); generation.current?.abort(); planning.current?.abort() }, [])
  const fix = draft.autoFix
  const repoUrl = fix.repoUrl.trim(), localPath = fix.localPath.trim()
  const hasSource = Boolean(repoUrl || localPath)
  const supportsCodePath = state.projects.some(p => typeof p.autoFix?.codePath === 'string')
  const supportsJointTest = project ? !!project.jointTestSupported : state.projects.some(p => p.jointTestSupported)
  const supportsLayout = project?.layoutSupported ?? state.projects.some(p => p.layoutSupported)
  const layout = projectLayoutMode(project, fix.codePath)
  const migrating = layout === 'migrate'
  const modified = draft !== initial && JSON.stringify(draft) !== JSON.stringify(initial)
  const sessionHint = sessionBlocked ? '请先保存或放弃共享设置和机器人草稿。'
    : !supportsLayout ? '请重载插件并刷新页面后再搭建测试环境。'
    : !hasSource ? '请先填写远程仓库地址或本地仓库路径。'
    : !project || modified ? '请先保存项目，再搭建测试环境。' : ''
  const pattern = fix.deployRef === 'tag-pattern'
  const invalidTimeout = !Number.isInteger(fix.testTimeoutSec) || fix.testTimeoutSec < 1 || fix.testTimeoutSec > 3600
  const invalid = !draft.name.trim() ? '请输入项目名称。'
    : draft.key.trim() && !/^[A-Z][A-Z0-9_-]{0,23}$/.test(draft.key.trim()) ? '标识须以字母开头，仅可使用字母、数字、短横线和下划线。'
    : fix.enabled && !hasSource ? '启用自动修复需要填写远程仓库或本地路径。'
    : pattern && !fix.tagPattern.trim() ? '请填写 Tag 正则。'
    : !supportsJointTest && fix.jointTestCommand !== undefined ? '请重载插件并刷新页面后再保存联合测试命令。'
    : invalidTimeout ? '测试超时须为 1–3600 秒的整数。' : ''

  function update(patch: Partial<ProjectAutoFix>, affectsProbe = false) {
    if (affectsProbe) { request.current?.abort(); setProbe(undefined) }
    if ('repoUrl' in patch || 'localPath' in patch || 'baseBranch' in patch) cancelGeneration()
    setDraft(current => ({ ...current, autoFix: { ...current.autoFix, ...patch } }))
  }

  async function browse(key: 'localPath' | 'codePath') {
    if (busy || picker.current || (key === 'codePath' && !supportsCodePath)) return
    const ticket = Symbol()
    picker.current = ticket
    setPicking(key)
    setPickError('')
    try {
      const directory = await pickProjectDirectory(ctx)
      if (picker.current === ticket && directory && directory !== fix[key]) {
        update({ [key]: directory }, key === 'localPath')
      }
    } catch (cause) {
      const fieldName = key === 'localPath' ? '本地仓库路径' : '代码保存路径'
      if (picker.current === ticket) setPickError(`${fieldName}：${cause instanceof Error ? cause.message : '请手动输入路径。'}`)
    } finally {
      if (picker.current === ticket) {
        picker.current = undefined
        setPicking(undefined)
      }
    }
  }

  function cancelGeneration() {
    generation.current?.abort()
    setGenerationStatus(undefined)
  }

  async function generate() {
    if (busy || generating || !hasSource) return
    if (draft.description.trim() && !window.confirm('生成成功后会替换当前项目说明，继续吗？')) return
    const source = descriptionSource(fix)
    const controller = new AbortController()
    generation.current?.abort()
    generation.current = controller
    const { signal } = controller
    setGenerationStatus({ state: 'running', message: '正在读取 README 并生成说明…' })
    try {
      const response = await fetch('/dsh-spec-robot/projects/description', {
        method: 'POST', signal, mode: 'same-origin', redirect: 'error', headers: { 'content-type': 'application/json' },
        body: JSON.stringify(source),
      })
      const data = await response.json().catch(() => null)
      if (signal.aborted) return
      if (!response.ok) throw new Error(data?.error || projectReadError(response.status))
      if (applyDescription(draft, source, draft.description, data?.description) === draft) throw new Error('未生成有效说明，请重试。')
      setDraft(current => applyDescription(current, source, draft.description, data.description))
      setGenerationStatus({ state: 'success', message: '已填入草稿，请核对并保存项目。' })
    } catch (cause) {
      if (!signal.aborted) setGenerationStatus({ state: 'error', message: cause instanceof Error ? cause.message : '生成失败，请重试。' })
    }
  }

  async function planEnvironment() {
    if (busy || planning.current || !project || sessionHint || generating || picking || project.archived) return
    setOpening(true)
    setSessionError('')
    try {
      if (await openEnvironmentSession(ctx, project.id, planning)) (onSessionOpened ?? onCancel)()
    } catch (cause) {
      setSessionError(cause instanceof Error ? cause.message : '无法打开测试环境会话，请稍后重试。')
    } finally { setOpening(false) }
  }

  async function checkRepo() {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    const { signal } = controller
    setProbe({ state: 'running', message: '正在检测…' })
    try {
      const response = await fetch('/dsh-spec-robot/autofix/check', {
        method: 'POST', signal, mode: 'same-origin', redirect: 'error', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ repoUrl, localPath, baseBranch: fix.baseBranch.trim(), deployRef: fix.deployRef, tagPattern: fix.tagPattern }),
      })
      const data = await response.json()
      const ok = response.ok && data.ok === true
      if (!signal.aborted) setProbe({ state: ok ? 'success' : 'error',
        message: data.message || data.error || (ok ? '仓库检测通过。' : `仓库检测失败（HTTP ${response.status}）`) })
    } catch {
      if (!signal.aborted) setProbe({ state: 'error', message: '无法检测仓库，请检查插件连接后重试。' })
    }
  }

  function cancel() {
    if (!busy && (!modified || window.confirm('放弃尚未保存的项目修改？'))) onCancel()
  }

  function save(migrateLayout = false) {
    if (busy || picker.current || generating || invalid || migrating !== migrateLayout) return
    if (migrateLayout && !window.confirm(`确认保存当前修改，并切换到新版独占目录？\n${fix.codePath?.trim()}\n仅新任务使用此目录，不会搬移旧代码、未推送提交或历史会话。`)) return
    const values = { ...draft, name: draft.name.trim(), key: draft.key.trim(), autoFix: { ...fix, repoUrl, localPath } }
    onSave(project ? { action: 'edit', id: project.id, ...values, ...(migrateLayout ? { migrateLayout: true } : {}) } : { action: 'create', ...values })
  }

  return <Drawer open rootStyle={drawerInset} width={536} title={project ? '编辑项目' : '新建项目'} onClose={cancel}
    closable={!busy} maskClosable={!busy} keyboard={!busy} footer={<>
      {error && <Alert type="error" role="alert" message={error} style={{ marginBottom: 8 }} />}
      <div style={row}>
        <span style={muted} role="status">{invalid}</span>
        <div style={{ display: 'flex', gap: 8 }}>
          <Button disabled={busy} onClick={cancel}>取消</Button>
          <Button type="primary" loading={saving} disabled={opening || !!invalid || generating || !!picking || migrating} onClick={() => save()}>{project ? '保存项目' : '创建项目'}</Button>
        </div>
      </div>
    </>}>
    <div style={{ ...field, gap: 12 }}>
      {project && <div style={{ ...muted, overflowWrap: 'anywhere' }}>项目 ID：{project.id}</div>}
      {project?.inherited && <Alert type="info" message="当前沿用旧版设置。保存后，此项目将使用独立配置。" />}
      <div style={pair}>
        <label style={field}>项目名称<Input autoFocus required disabled={busy} maxLength={64} value={draft.name}
          placeholder="例如：商城管理系统" onChange={e => setDraft({ ...draft, name: e.target.value })} /></label>
        <label style={field}>项目标识<Input disabled={busy} maxLength={24} value={draft.key}
          placeholder="可选，例如 MALL" onChange={e => setDraft({ ...draft, key: e.target.value.toUpperCase() })} /></label>
      </div>
      <div style={field}>
        <div style={row}><span>项目说明</span>
          {generating ? <Button size="small" onClick={cancelGeneration}>取消生成</Button>
            : <Button size="small" disabled={busy || !hasSource} onClick={generate}>从 README 生成</Button>}
        </div>
        <Input.TextArea aria-label="项目说明" disabled={busy} value={draft.description} maxLength={500}
          autoSize={{ minRows: 2, maxRows: 4 }} placeholder="描述项目用途、功能和特有术语，最多 500 字"
          onChange={e => { cancelGeneration(); setDraft({ ...draft, description: e.target.value }) }} />
        <span style={muted}>{!hasSource && '请先在下方填写仓库地址或本地路径。'}生成时会向问题分类模型发送基线 README 摘选。智能归属及重新识别会向该模型发送项目说明和反馈正文、归纳标题、摘要、问题类型，以及候选项目的名称和标识。请勿包含凭据或敏感信息。</span>
        {generationStatus && <span role="status" style={{ ...muted, color: generationStatus.state === 'error' ? token.colorErrorText : token.colorTextSecondary }}>{generationStatus.message}</span>}
      </div>
      {!project?.archived && <div style={field}>关联机器人
        <Select mode="multiple" allowClear aria-label="关联机器人" optionFilterProp="label" disabled={busy || !bots?.length}
          placeholder={botError ? '无法读取机器人，原关联将保留' : !bots ? '加载中…' : bots.length ? '选择一台或多台机器人' : '请先接入机器人'}
          options={bots?.map(b => ({ value: b.id, label: b.name === platformLabel(b.platform) ? b.name : `${platformLabel(b.platform)} · ${b.name}` }))}
          value={draft.botIds ?? (project && bots ? relatedBots(state, bots, project.id) : [])}
          onChange={botIds => setDraft({ ...draft, botIds })} />
        <span style={muted}>未指定标识且有多个候选时，机器人可在允许范围内将同一问题分给一个或多个项目。请在说明中写清项目负责的模块与分工。取消关联也会从默认项和群范围中移除此项目。</span>
      </div>}
      <div style={row}><strong>代码仓库</strong>
        <Button size="small" disabled={busy || !hasSource} loading={probe?.state === 'running'} onClick={checkRepo}>检测仓库</Button>
      </div>
      <label style={field}>远程仓库地址<Input disabled={busy} value={fix.repoUrl} autoComplete="off" placeholder="SSH 或 HTTPS 地址，不含凭据"
        onChange={e => update({ repoUrl: e.target.value }, true)} /></label>
      <div style={field}>本地仓库路径（来源）
        <div style={row}>
          <Input aria-label="本地仓库路径（来源）" disabled={busy || !!picking} allowClear value={fix.localPath} placeholder="可选，填写 Git 仓库的绝对路径"
            onChange={e => { setPickError(''); update({ localPath: e.target.value }, true) }} />
          <Button aria-label="浏览本地仓库路径" disabled={busy || !!picking} loading={picking === 'localPath'} onClick={() => browse('localPath')}>浏览</Button>
        </div>
      </div>
      <div style={muted}>优先克隆本地已提交代码，不直接修改原目录。同时填写时，本地 origin 须与远程仓库一致。两项都留空则仅收集问题。</div>
      <div style={field}>代码保存路径
        <div style={row}>
          <Input aria-label="代码保存路径" disabled={busy || !!picking || !supportsCodePath} allowClear value={fix.codePath ?? ''}
            placeholder="项目专用空目录，留空使用默认位置"
            onChange={e => { setPickError(''); update({ codePath: e.target.value }) }} />
          <Button aria-label="浏览代码保存路径" disabled={busy || !!picking || !supportsCodePath} loading={picking === 'codePath'} onClick={() => browse('codePath')}>浏览</Button>
        </div>
      </div>
      {pickError && <Alert type="warning" role="alert" message={pickError} />}
      <div style={muted}>{!supportsCodePath ? '当前插件尚不支持代码保存路径，请重载插件并刷新页面。'
        : !supportsLayout ? '当前插件仍使用旧版目录，请重载插件并刷新页面。'
        : layout === 'legacy' ? '旧布局：自定义路径下保留 dsh-spec-robot 子目录。填写新的独占空目录后，可单独确认切换到新版布局。清空并保存恢复默认位置。'
        : '请选择项目独占的空目录，不能与源仓库或其他项目重叠。其下直接使用 repos、project、worktrees 和 environment；清空并保存恢复默认位置。'}</div>
      {migrating && <Alert type="warning" role="status" message="切换目录仅影响新任务，不搬移旧代码或历史会话。"
        description={<Button disabled={busy || !!invalid || generating || !!picking} onClick={() => save(true)}>保存并切换到新布局</Button>} />}
      <div style={pair}>
        <label style={field}>基线分支<Input disabled={busy} value={fix.baseBranch} placeholder="留空使用仓库默认分支"
          onChange={e => update({ baseBranch: e.target.value }, true)} /></label>
        <div style={field}>版本来源<Select aria-label="版本来源" disabled={busy} value={fix.deployRef} onChange={deployRef => update({ deployRef }, true)}
          options={[{ value: 'latest-commit', label: '最新提交' }, { value: 'latest-tag', label: '最新 Tag' }, { value: 'tag-pattern', label: '按 Tag 正则匹配' }]} /></div>
      </div>
      {pattern && <label style={field}>Tag 正则<Input disabled={busy} value={fix.tagPattern} placeholder="例如 ^v[0-9]+"
        onChange={e => update({ tagPattern: e.target.value }, true)} /></label>}
      {probe && <Alert role="status" type={probe.state === 'running' ? 'info' : probe.state} message={probe.message} style={{ overflowWrap: 'anywhere' }} />}
      <div style={{ ...row, borderTop: `1px solid ${token.colorBorderSecondary}`, paddingTop: 12 }}>
        <strong>启用项目自动修复</strong><Switch aria-label="启用项目自动修复" checked={fix.enabled} disabled={busy} onChange={value => update({ enabled: value })} />
      </div>
      {project?.archived || enabled === false ? <div style={muted}>{project?.archived ? '项目已归档，恢复后才能启动任务。' : '全局自动修复已暂停，请在设置中开启。'}</div> : null}
      {!fix.enabled && hasSource && !project?.archived && enabled !== false && <div style={muted}>关闭时仍可在问题卡片手动只读分析，不会自动分析、修复或发布。</div>}
      {(fix.enabled || hasSource || invalidTimeout) && <>
        <div style={pair}>
          <div style={field}>自动分析<Select aria-label="自动分析" value={fix.autoAnalyze} disabled={busy || !fix.enabled} onChange={autoAnalyze => update({ autoAnalyze })}
            options={[{ value: 'all', label: '全部新问题' }, { value: 'high-bug', label: '仅高优先级 Bug' }, { value: 'off', label: '仅手动分析' }]} /></div>
          <div style={field}>SDD 模式<Select aria-label="SDD 模式" value={fix.sddMode} disabled={busy} onChange={sddMode => update({ sddMode })}
            options={[{ value: 'auto', label: '自动检测' }, { value: 'on', label: '强制开启' }, { value: 'off', label: '关闭' }]} /></div>
          <div style={field}>
            <div style={{ ...row, flexWrap: 'wrap', gap: 4 }}>
              <span>测试命令</span>
              {opening ? <Button size="small" onClick={() => planning.current?.abort()}>停止等待</Button>
                : <Button size="small" disabled={busy || !!sessionHint || generating || !!picking || !!project?.archived}
                  onClick={planEnvironment}>搭建测试环境</Button>}
            </div>
            <Input aria-label="测试命令" value={fix.testCommand} disabled={busy || !fix.enabled} placeholder="例如 pnpm test" onChange={e => update({ testCommand: e.target.value })} />
          </div>
          <label style={field}><span style={{ display: 'flex', alignItems: 'center', minHeight: token.controlHeightSM }}>测试超时（秒）</span><InputNumber value={fix.testTimeoutSec || null} min={1} max={3600} disabled={busy || (!fix.enabled && !invalidTimeout)}
            style={{ width: '100%' }} onChange={value => update({ testTimeoutSec: value ?? 0 })} /></label>
        </div>
        {sessionError && <Alert type="error" role="alert" message={sessionError} style={{ overflowWrap: 'anywhere' }} />}
        <div style={muted} role="status">{opening ? '正在准备项目源码和「自动审查」会话，停止等待不会撤销已创建的会话。' : sessionHint || '在项目工作区新建「自动审查」会话，先给出搭建方案，等你确认后再执行。'}</div>
        {fix.enabled && <>
          <div style={muted}>自动分析只读，智能归属的问题需手动分析。修复需手动触发。单项目未配置测试命令时最多部分验证，发布前需人工确认。</div>
          <label style={field}>联合测试命令（多项目）
            <Input value={fix.jointTestCommand ?? ''} maxLength={4096} autoComplete="off" disabled={busy || !supportsJointTest}
              placeholder="仅在一个参与项目配置" onChange={e => update({ jointTestCommand: e.target.value })} />
          </label>
          <div style={muted}>{supportsJointTest
            ? '每轮只运行一次，使用上方超时。仅填写可信命令，不含凭据。通过 DSH_JOINT_MANIFEST 读取全部修复版本，在 DSH_JOINT_RESULT 写入逐项目验收回执。已分析的问题须重新联合分析。'
            : '请重载插件并刷新页面后再配置联合测试命令。'}</div>
        </>}
        <div style={field}>发布方式<Select aria-label="发布方式" disabled={busy || !fix.enabled || !repoUrl} value={fix.prMode} onChange={prMode => update({ prMode })}
          options={[{ value: 'compare-link', label: '推送并生成比对链接' }, { value: 'api', label: 'GitHub API 创建 PR' },
            ...(fix.prMode === 'gh' ? [{ value: 'gh', label: 'gh（旧配置，按比对链接处理）' }] : [])]} /></div>
        {fix.enabled && <div style={muted}>{repoUrl ? '完整验证通过后将自动推送到远程仓库。' : '仅设置本地仓库时可修复和验证，不会发布。'}</div>}
      </>}
    </div>
  </Drawer>
}
