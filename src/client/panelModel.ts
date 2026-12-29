import type { Issue, IssueStatus, Project, ProjectTask } from './types'

export const DEFAULT_ID = 'dsh-spec-robot-issues'
export const LEGACY_ICONS = ['🐞', '📋', '📊', '🤖', '🛒', '🧰', '💡', '🚀', '🔧', '📱', '🎯', '📦']
export const iconGroups = {
  常用: {
    BugOutlined: '缺陷 问题 虫', HomeOutlined: '首页 主页', AppstoreOutlined: '应用 网格', StarOutlined: '收藏 星标',
    HeartOutlined: '喜欢 关注', BulbOutlined: '创意 灵感 需求', BellOutlined: '通知 提醒', FlagOutlined: '标记 旗帜',
    RocketOutlined: '火箭 发布', SearchOutlined: '搜索 查询', SettingOutlined: '设置 配置', TagOutlined: '标签',
  },
  开发: {
    RobotOutlined: '机器人 人工智能 AI', CodeOutlined: '代码 终端', GithubOutlined: '代码 仓库', BranchesOutlined: '分支 Git',
    ApiOutlined: '接口 插件', DatabaseOutlined: '数据库', CloudServerOutlined: '云服务器', ToolOutlined: '工具 修复',
    BuildOutlined: '构建 模块', ExperimentOutlined: '实验 测试', DeploymentUnitOutlined: '部署 集群', ConsoleSqlOutlined: '控制台 数据查询',
  },
  项目: {
    ProjectOutlined: '项目 看板', IssuesCloseOutlined: '关闭问题 工单', AuditOutlined: '审核 验收', SolutionOutlined: '方案 解决',
    ScheduleOutlined: '计划 排期', CalendarOutlined: '日历 日期', ClockCircleOutlined: '时间 待办', HistoryOutlined: '历史 记录',
    CheckCircleOutlined: '成功 完成', WarningOutlined: '警告 风险', ExclamationCircleOutlined: '异常 错误', SyncOutlined: '同步 处理中',
  },
  文件: {
    FolderOutlined: '文件夹 目录', FolderOpenOutlined: '打开文件夹', FileOutlined: '文件', FileTextOutlined: '文档 文本',
    BookOutlined: '书籍 知识库', ReadOutlined: '阅读 手册', SnippetsOutlined: '片段 剪贴板', ProfileOutlined: '清单 档案',
    FilePdfOutlined: '文档 PDF', FileExcelOutlined: '表格 Excel', FileZipOutlined: '压缩包 归档', SaveOutlined: '保存 磁盘',
  },
  数据: {
    BarChartOutlined: '统计 柱状图', LineChartOutlined: '趋势 折线图', PieChartOutlined: '分析 饼图', AreaChartOutlined: '面积图',
    DashboardOutlined: '仪表盘 监控', FundOutlined: '走势 基金', DotChartOutlined: '散点图', TableOutlined: '表格 数据',
    RiseOutlined: '增长 上升', FallOutlined: '下降', MonitorOutlined: '监控', HeatMapOutlined: '热力图',
  },
  业务: {
    ShoppingCartOutlined: '电商 购物车', ShopOutlined: '商城 店铺', ShoppingOutlined: '购物 商品', GiftOutlined: '礼物 活动',
    WalletOutlined: '钱包 财务', CreditCardOutlined: '支付 银行卡', AccountBookOutlined: '账本 账单', BankOutlined: '银行 金融',
    CarOutlined: '车辆 物流', EnvironmentOutlined: '地址 定位', GlobalOutlined: '全球 国际 网站', CustomerServiceOutlined: '客服 支持',
  },
  协作: {
    TeamOutlined: '团队 成员', UserOutlined: '用户 个人', UsergroupAddOutlined: '添加成员 群组', ContactsOutlined: '联系人',
    MessageOutlined: '消息 反馈', CommentOutlined: '评论 讨论', MailOutlined: '邮件 信箱', SendOutlined: '发送',
    NotificationOutlined: '公告 广播', ShareAltOutlined: '分享', WechatOutlined: '微信', QqOutlined: '腾讯 QQ',
  },
  设备: {
    MobileOutlined: '手机 移动端', TabletOutlined: '平板', DesktopOutlined: '桌面 电脑', LaptopOutlined: '笔记本',
    CameraOutlined: '相机 拍照', PictureOutlined: '图片 相册', VideoCameraOutlined: '视频', AudioOutlined: '音频 语音',
    WifiOutlined: '无线 网络', ThunderboltOutlined: '闪电 性能', ControlOutlined: '控制 调节', SafetyCertificateOutlined: '安全 证书',
  },
} as const
export type IconName = { [K in keyof typeof iconGroups]: keyof typeof iconGroups[K] }[keyof typeof iconGroups]
const iconList = Object.entries(iconGroups).flatMap(([group, entries]) =>
  Object.entries(entries).map(([key, keywords]) => ({ group, key, keywords, label: keywords.split(' ')[0] })))
export const ICONS = iconList.map(item => item.key)
export const iconLabels = new Map(iconList.map(item => [item.key, item.label]))
export function searchIcons(query: string, group = '全部') {
  const needle = query.trim().toLowerCase()
  return iconList.filter(item => (group === '全部' || item.group === group) &&
    `${item.key} ${item.group} ${item.keywords}`.toLowerCase().includes(needle)).map(item => item.key)
}
const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
export function panelInitial(title: string) {
  return segmenter.segment(title.trim())[Symbol.iterator]().next().value?.segment ?? ''
}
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
  id: DEFAULT_ID, title: '问题面板', pageTitle: '', icon: 'BugOutlined', order: 0,
  projectIds: null, includeUnassigned: true,
}
export const PANEL_KEY = 'dsh-spec-robot:panels:v1'
const customId = /^dsh-spec-robot-issues-[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i

export function panelError(panel: Panel, panels: Panel[]): string {
  if (!panel || typeof panel.id !== 'string' || (panel.id !== DEFAULT_ID && !customId.test(panel.id))) return '面板标识无效'
  if (typeof panel.title !== 'string' || !panel.title.trim() || panel.title.length > 32) return '请输入 1–32 字侧边栏标题'
  if (typeof panel.pageTitle !== 'string' || panel.pageTitle.length > 64) return '页面标题最多 64 字'
  if (panels.some(p => p.id !== panel.id && p.title.trim().toLowerCase() === panel.title.trim().toLowerCase())) return '面板名称重复'
  if (panel.icon !== '' && !iconLabels.has(panel.icon) && !LEGACY_ICONS.includes(panel.icon)) return '面板图标无效'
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

export function linkProjects(panel: Panel, ids: string[]): Panel {
  if (panel.projectIds === null) return panel
  return { ...panel, projectIds: [...new Set([...panel.projectIds, ...ids])] }
}

export function unlinkProject(panel: Panel, id: string): Panel {
  if (panel.projectIds === null) throw new Error('请先在面板管理中改为指定项目。')
  const projectIds = panel.projectIds.filter(value => value !== id)
  if (!projectIds.length && !panel.includeUnassigned) throw new Error('请先关联其他项目，或在面板管理中勾选包含待分配问题。')
  return { ...panel, projectIds }
}

export function showProjectFilter(panel: Panel, count: number) {
  return count + Number(panel.includeUnassigned) > 1
}

export function createdProjectId(before: Project[], after: Project[], name: string) {
  const matches = after.filter(p => p.name === name.trim() && !before.some(old => old.id === p.id))
  if (matches.length !== 1) throw new Error('未能确认新项目编号。')
  return matches[0].id
}

/** 仅对面板可见任务汇总；完成的任务不阻塞其余任务进入待审核。 */
function visibleStatus(tasks: ProjectTask[]): IssueStatus {
  if (tasks.every(task => task.status === 'done')) return 'done'
  if (tasks.every(task => task.status === 'open')) return 'open'
  if (tasks.every(task => task.status === 'review' || task.status === 'done')) return 'review'
  return 'doing'
}

export function panelIssues(panel: Panel, issues: Issue[]) {
  const ids = panel.projectIds && new Set(panel.projectIds)
  return issues.flatMap(issue => {
    if (issue.tasks) {
      const tasks = ids ? issue.tasks.filter(task => ids.has(task.projectId)) : issue.tasks
      return tasks.length ? [{ ...issue, projectId: tasks[0].projectId, tasks, status: visibleStatus(tasks) }] : []
    }
    const visible = issue.projectId === null ? panel.includeUnassigned : !ids || ids.has(issue.projectId ?? 'default')
    return visible ? [issue] : []
  })
}
