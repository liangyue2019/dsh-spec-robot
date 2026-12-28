import type { Issue, Project } from './types'

export const DEFAULT_ID = 'dsh-spec-robot-issues'
export const ICONS = ['🐞', '📋', '📊', '🤖', '🛒', '🧰', '💡', '🚀', '🔧', '📱', '🎯', '📦']
export type PanelAction = 'create' | 'edit' | 'delete'
export interface Panel {
  id: string
  title: string
  pageTitle: string
  icon: string
  order: number
  projectIds: string[] | null
  includeUnassigned: boolean
}
export const DEFAULT_PANEL: Panel = {
  id: DEFAULT_ID, title: '问题面板', pageTitle: '', icon: ICONS[0], order: 0,
  projectIds: null, includeUnassigned: true,
}
export const PANEL_KEY = 'dsh-spec-robot:panels:v1'
const customId = /^dsh-spec-robot-issues-[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i

export function panelError(panel: Panel, panels: Panel[]): string {
  if (!panel || typeof panel.id !== 'string' || (panel.id !== DEFAULT_ID && !customId.test(panel.id))) return '面板标识无效'
  if (typeof panel.title !== 'string' || !panel.title.trim() || panel.title.length > 32) return '请输入 1–32 字侧边栏标题'
  if (typeof panel.pageTitle !== 'string' || panel.pageTitle.length > 64) return '页面标题最多 64 字'
  if (panels.some(p => p.id !== panel.id && p.title.trim().toLowerCase() === panel.title.trim().toLowerCase())) return '面板名称重复'
  if (!ICONS.includes(panel.icon)) return '请选择面板图标'
  if (!Number.isInteger(panel.order) || panel.order < 0 || panel.order > 99) return '排序须为 0–99 的整数'
  const ids = panel.projectIds
  if (typeof panel.includeUnassigned !== 'boolean' || (ids !== null && (!Array.isArray(ids) ||
    ids.some(id => typeof id !== 'string' || !id.trim()) || new Set(ids).size !== ids.length))) return '项目范围无效'
  if (ids?.length === 0 && !panel.includeUnassigned) return '请选择至少一个项目或包含待分配问题'
  return ''
}

export function changePanels(panels: Panel[], id: string | null, next: Panel | null): Panel[] {
  if (id !== null && !panels.some(p => p.id === id)) throw new Error('面板不存在')
  if (!next) {
    if (!id || id === DEFAULT_ID) throw new Error('默认面板不能删除')
    return panels.filter(p => p.id !== id)
  }
  if (id === null ? panels.some(p => p.id === next.id) : next.id !== id) throw new Error('面板标识冲突')
  const error = panelError(next, panels)
  if (error) throw new Error(error)
  const saved = { ...next, title: next.title.trim(), pageTitle: next.pageTitle.trim() }
  return id === null ? [...panels, saved] : panels.map(p => p.id === id ? saved : p)
}

export function readPanels(storage: Pick<Storage, 'getItem'>): Panel[] {
  try {
    const raw = storage.getItem(PANEL_KEY)
    if (!raw) return [DEFAULT_PANEL]
    const list: Panel[] = JSON.parse(raw)
    if (Array.isArray(list) && list.some(p => p.id === DEFAULT_ID) && new Set(list.map(p => p.id)).size === list.length &&
      list.every(p => !panelError(p, list))) return list
  } catch { /* 读取失败仍保留默认入口；写入失败会报告。 */ }
  return [DEFAULT_PANEL]
}

export function writePanels(storage: Pick<Storage, 'setItem'>, panels: Panel[]) {
  try { storage.setItem(PANEL_KEY, JSON.stringify(panels)) }
  catch { throw new Error('无法保存面板，请检查本地存储权限和可用空间。') }
}

export function panelProjects(panel: Panel, projects: Project[]) {
  const ids = panel.projectIds
  return ids === null ? projects : projects.filter(p => ids.includes(p.id))
}

export function panelIssues(panel: Panel, issues: Issue[]) {
  const ids = panel.projectIds && new Set(panel.projectIds)
  return issues.filter(issue => issue.projectId === null ? panel.includeUnassigned : !ids || ids.has(issue.projectId ?? 'default'))
}
