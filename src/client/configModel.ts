/**
 * 设置表单的结构与纯逻辑：字段分组、tab 归属、可见性与校验。
 *
 * 单独放在这里，既不依赖 React / antd，也方便离线测试。
 * 仅展示 Host Config schema 中仍归共享设置管理的字段。
 */
import type { BotRoute, ClientContext, Project, ProjectState } from './types'

export async function pickProjectDirectory(ctx?: Pick<ClientContext, 'get'>): Promise<string | null> {
  try {
    const workspace = ctx?.get?.<{ pickDirectory(): Promise<string | null> }>('uiWorkspace')
    const directory = await workspace?.pickDirectory()
    if (directory === null || (typeof directory === 'string' && directory.trim())) return directory
  } catch {
    throw new Error('打开文件夹选择器失败，请重试或手动输入路径。')
  }
  throw new Error('当前环境不支持文件夹选择，请手动输入路径。')
}

// 桌面窗口上沿为可拖动标题栏，右上角另有原生窗口按钮。
export const drawerInset = { top: 44 }
export const reloadProjects = '项目配置接口不可用。请重载 DSH Spec Robot 插件，再刷新页面。'
export function projectReadError(status: number) {
  return status === 405 || status === 404 ? `${reloadProjects}（HTTP ${status}）` : `HTTP ${status}`
}

export function hasProjectSettings(state: Partial<ProjectState> | null | undefined) {
  return !!state?.botProjects && Array.isArray(state.projects) && state.projects.some(p => p?.id === 'default') &&
    state.projects.every(p => typeof p?.ready === 'boolean' && typeof p.autoFix?.enabled === 'boolean' &&
      typeof p.autoFix.repoUrl === 'string' && typeof p.autoFix.localPath === 'string')
}

type Bindings = Pick<ProjectState, 'botProjects' | 'botRoutes'>

type Source = Pick<Project['autoFix'], 'repoUrl' | 'localPath' | 'baseBranch'>

export function descriptionSource({ repoUrl, localPath, baseBranch }: Source) {
  return { repoUrl: repoUrl.trim(), localPath: localPath.trim(), baseBranch: baseBranch.trim() }
}

export function projectLayoutMode(project: Project | undefined, nextPath = '') {
  if (!project) return 'direct'
  if (!project.layoutSupported) return 'unsupported'
  const { layoutVersion, codePath, repoUrl, localPath } = project.autoFix
  if (layoutVersion === 2 || (!repoUrl && !localPath && !codePath)) return 'direct'
  const pathKey = (value = '') => {
    const path = value.trim()
    return /^[a-z]:[\\/]/i.test(path) ? path.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase() : path.replace(/\/+$/, '')
  }
  return nextPath.trim() && pathKey(nextPath) !== pathKey(codePath) ? 'migrate' : 'legacy'
}

export async function openEnvironmentSession(ctx: Pick<ClientContext, 'get'> | undefined, projectId: string,
  lock: { current: AbortController | undefined }, post = fetch) {
  if (lock.current) return false
  if (typeof projectId !== 'string' || !projectId.trim()) throw new Error('请先保存项目。')
  const workspace = ctx?.get?.<{ openSession(id: string): void }>('uiWorkspace')
  if (typeof workspace?.openSession !== 'function') throw new Error('当前环境不支持会话跳转，请在 DSH 工作区中打开。')
  const controller = new AbortController()
  lock.current = controller
  const { signal } = controller
  const timeout = setTimeout(() => controller.abort('timeout'), 400_000)
  try {
    const response = await post('/dsh-spec-robot/projects/test-environment', {
      method: 'POST', signal, mode: 'same-origin', redirect: 'error', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ projectId }),
    }).catch(() => null)
    if (!response && !signal.aborted) throw new Error('连接中断，请先检查会话列表，避免重复创建。')
    const data = await response?.json().catch(() => null)
    if (signal.reason === 'timeout') throw new Error('创建会话请求超时，请先检查会话列表，避免重复创建。')
    if (signal.aborted || !response) return false
    if (!response.ok) throw new Error(data?.error || projectReadError(response.status))
    if (typeof data?.sessionId !== 'string' || !data.sessionId.trim()) throw new Error('未收到会话标识，请检查会话列表。')
    try { await workspace.openSession(data.sessionId) }
    catch { throw new Error(`会话 ${data.sessionId} 已创建，但跳转失败，请从会话列表打开。`) }
    return true
  } finally { clearTimeout(timeout); lock.current = undefined }
}

/** 生成期间可编辑其他字段；只对同一来源、同一原文的最新草稿应用结果。 */
export function applyDescription<T extends { autoFix: Source; description: string }>(draft: T, source: Source, original: string, value: unknown): T {
  const description = typeof value === 'string' ? value.trim() : ''
  const current = descriptionSource(draft.autoFix)
  if (!description || description.length > 500 || draft.description !== original || current.repoUrl !== source.repoUrl ||
    current.localPath !== source.localPath || current.baseBranch !== source.baseBranch) return draft
  return { ...draft, description }
}

export function hasRouting(state: Partial<Bindings>) {
  return !!state.botRoutes && typeof state.botRoutes === 'object' && !Array.isArray(state.botRoutes)
}

export function routeForBot(state: Bindings, id: string): BotRoute {
  const route = state.botRoutes?.[id]
  if (route) return route
  return { projectIds: [state.botProjects[id] ?? 'default'], defaultProjectId: null, groups: [] }
}

export function relatedBots(state: Bindings, bots: Bot[], projectId: string) {
  return bots.filter(b => routeForBot(state, b.id).projectIds.includes(projectId)).map(b => b.id)
}

export function changeProjects(route: BotRoute, projectIds: string[]): BotRoute {
  const keep = (id: string) => projectIds.includes(id)
  return { projectIds, defaultProjectId: route.defaultProjectId && keep(route.defaultProjectId) ? route.defaultProjectId : null,
    groups: route.groups.map(g => ({ ...g, projectIds: g.projectIds.filter(keep) })) }
}

export function routeError(route: BotRoute) {
  const groups = new Set<string>()
  for (const rule of route.groups) {
    const id = rule.groupId.trim()
    if (!id) return '请填写群 ID。'
    if (groups.has(id)) return '群 ID 重复，请合并规则。'
    groups.add(id)
    if (!rule.projectIds.length) return '请为每个群选择项目，或移除空规则。'
  }
  return ''
}

export type FieldType = 'text' | 'number' | 'switch' | 'lines' | 'paragraph'

export interface FieldSpec {
  /** 配置路径，点号分隔，相对于插件行 config 的根。 */
  path: string
  label: string
  type: FieldType
  hint?: string
  placeholder?: string
  /** 保存后需要重载插件才会生效。 */
  reloadRequired?: boolean
}

export interface GroupSpec {
  /** 所属 tab。 */
  tab: SettingsTabKey
  /** tab 内的小组标题。 */
  title: string
  fields: FieldSpec[]
}

export type SettingsTabKey = 'bot' | 'issues' | 'autofix'

export interface SettingsTabSpec {
  key: SettingsTabKey
  label: string
  /** 每个 tab 顶部的一行说明。 */
  description: string
}

export const SETTINGS_TABS: SettingsTabSpec[] = [
  {
    key: 'bot',
    label: '机器人接入',
    description: '可添加多个 QQ、企业微信或飞书机器人。机器人单独保存，即时生效。',
  },
  {
    key: 'issues',
    label: '问题记录',
    description: '决定消息如何被识别为问题、如何回复，以及问题保存在哪里。',
  },
  {
    key: 'autofix',
    label: '自动修复',
    description: '本机统一控制流水线开关和自动分析并发。仓库缓存和工作区由插件按项目自动管理。',
  },
]

export const CONFIG_GROUPS: GroupSpec[] = [
  {
    tab: 'bot',
    title: '共享设置',
    fields: [{ path: 'replyPrefix', label: '回复前缀', type: 'text' }],
  },
  {
    tab: 'issues',
    title: '识别与模型',
    fields: [
      { path: 'issueMode', label: '记录问题', type: 'switch', hint: '关闭后只聊天，不判定问题。' },
      { path: 'provider', label: '大模型 provider', type: 'text', placeholder: '留空用 DSH 当前默认模型', hint: '分类用的模型；与 id 成对填写才生效。' },
      { path: 'model', label: '大模型 id', type: 'text', placeholder: '例如 deepseek-flash', hint: '改动即时生效。' },
      { path: 'issueKinds', label: '问题类型', type: 'lines', hint: '一行一个，例如 bug / optimization。' },
    ],
  },
  {
    tab: 'issues',
    title: '回复与存储',
    fields: [
      { path: 'defaultReply', label: '默认回复', type: 'paragraph', hint: '未判定为问题时的回复；清空后回退到内置文案。' },
      { path: 'issueStorePath', label: '问题库路径', type: 'text', hint: '留空用 DSH_HOME/dsh-spec-robot/issues.json。' },
      { path: 'issueRoute', label: 'HTTP 路由', type: 'text' },
    ],
  },
  {
    tab: 'autofix',
    title: '本机设置',
    fields: [
      {
        path: 'autoFix.enabled',
        label: '自动修复总开关',
        type: 'switch',
        hint: '关闭并保存后，所有项目暂停启动新任务。开启后仍需在对应项目中启用修复。',
      },
      {
        path: 'autoFix.maxConcurrent',
        label: '自动分析并发上限',
        type: 'number',
        hint: '同时运行多少条自动分析，默认 1；手动分析和修复不计入。',
      },
    ],
  },
]

const TAB_BY_PATH = new Map<string, SettingsTabKey>(
  CONFIG_GROUPS.flatMap((group) => group.fields.map((field) => [field.path, group.tab] as const)),
)

export interface Bot {
  id: string
  platform: 'qq' | 'wecom' | 'feishu'
  name: string
  accountId: string
  enabled: boolean
  respondToC2C: boolean
  allowedGroups: string[]
  configured: boolean
  status: string
}

export function botDraft(bot?: Bot) {
  return {
    id: bot?.id, name: bot?.name ?? '', platform: bot?.platform ?? 'qq',
    accountId: bot?.accountId ?? '', secret: '', groups: asLines(bot?.allowedGroups),
    enabled: bot?.enabled ?? true, respondToC2C: bot?.respondToC2C ?? false,
  }
}

export function botSave(draft: ReturnType<typeof botDraft>) {
  const { id, name, platform, accountId, secret, groups, enabled, respondToC2C } = draft
  return { action: 'save' as const, bot: {
    ...(id ? { id } : {}), name: name.trim(), platform, accountId: accountId.trim(),
    ...(secret.trim() ? { secret: secret.trim() } : {}),
    allowedGroups: parseLines(groups), enabled, respondToC2C,
  } }
}

export function settingsOps(values: Record<string, unknown>, draft: Record<string, unknown>) {
  return Object.entries(draft).flatMap(([key, input]) => {
    if (!TAB_BY_PATH.has(key) || readPath(values, key) === undefined) return []
    return [{ op: 'set' as const, path: key.split('.'), value: input }]
  })
}

/** 某个配置字段属于哪个 tab；未知路径返回 undefined。 */
export function tabForPath(path: string): SettingsTabKey | undefined {
  return TAB_BY_PATH.get(path)
}

/** 按点号路径读取嵌套值。 */
export function readPath(source: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((acc, key) => {
    if (acc === null || acc === undefined || typeof acc !== 'object') return undefined
    return (acc as Record<string, unknown>)[key]
  }, source)
}

/** 列表型字段：一行一个（也接受逗号分隔）。 */
export function asLines(value: unknown): string {
  return Array.isArray(value) ? value.join('\n') : typeof value === 'string' ? value : ''
}

/** 文本还原为数组，去掉空行与重复。 */
export function parseLines(text: string): string[] {
  const items = text
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter(Boolean)
  return [...new Set(items)]
}

/** 状态只反映已保存的 Host 配置，不把总开关草稿当成已生效。 */
export function projectStatus(project: Project, enabled: boolean) {
  if (project.archived) return '已归档'
  if (!project.autoFix) return '配置不可用'
  if (!project.autoFix?.localPath && !project.autoFix?.repoUrl) return '未配置仓库'
  if (!enabled) return '全局暂停'
  if (!project.autoFix.enabled) return project.analysisReady ? '仅手动分析' : '已停用'
  return project.ready ? '已就绪' : '未就绪'
}

/** 比较宿主值与草稿值；列表字段按内容比较，避免仅仅点过输入框就算未保存。 */
export function valuesEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true
  if (!Array.isArray(left) || !Array.isArray(right)) return false
  return left.length === right.length && left.every((item, index) => valuesEqual(item, right[index]))
}

/**
 * 校验跨字段依赖。传入取值函数，以便同时覆盖宿主快照和本地草稿。
 * 返回 path -> 错误文案；空对象表示通过。
 */
export function validateSettings(valueOf: (path: string) => unknown): Record<string, string> {
  const errors: Record<string, string> = {}
  const limit = valueOf('autoFix.maxConcurrent')
  if (limit !== undefined && (typeof limit !== 'number' || !Number.isSafeInteger(limit) || limit < 1)) {
    errors['autoFix.maxConcurrent'] = '自动分析并发上限必须为正整数'
  }
  return errors
}

export interface TabIndicatorState {
  /** 该 tab 中已修改但尚未保存的字段数。 */
  dirty: number
  /** 该 tab 中是否有未完成的必填项。 */
  invalid: boolean
}

/** 汇总每个 tab 的未保存数量与校验错误，用于 tab 上的 Orange/Red 提示点。 */
export function summarizeSettingsTabs(
  dirtyPaths: readonly string[],
  fieldErrors: Record<string, string>,
): Record<SettingsTabKey, TabIndicatorState> {
  const result: Record<SettingsTabKey, TabIndicatorState> = {
    bot: { dirty: 0, invalid: false },
    issues: { dirty: 0, invalid: false },
    autofix: { dirty: 0, invalid: false },
  }
  for (const path of dirtyPaths) {
    const tab = tabForPath(path)
    if (tab !== undefined) result[tab].dirty += 1
  }
  for (const path of Object.keys(fieldErrors)) {
    const tab = tabForPath(path)
    if (tab !== undefined) result[tab].invalid = true
  }
  return result
}
