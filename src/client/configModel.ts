/**
 * 设置表单的结构与纯逻辑：字段分组、tab 归属、可见性与校验。
 *
 * 单独放在这里，既不依赖 React / antd，也方便离线测试。
 * 字段结构与 Host 的 Config schema 一一对应。
 */

export type FieldType = 'text' | 'secret' | 'number' | 'switch' | 'select' | 'lines' | 'paragraph'

export interface FieldSpec {
  /** 配置路径，点号分隔，相对于插件行 config 的根。 */
  path: string
  label: string
  type: FieldType
  hint?: string
  placeholder?: string
  options?: { value: string; label: string }[]
  /** 仅在另一个字段等于某值时显示（条件展示，不改变存储）。 */
  visibleWhen?: { path: string; equals: string }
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
    description: 'QQ、企业微信和飞书可独立启用。修改标有「需重载」的设置后，请保存并重载插件。',
  },
  {
    key: 'issues',
    label: '问题记录',
    description: '决定消息如何被识别为问题、如何回复，以及问题保存在哪里。',
  },
  {
    key: 'autofix',
    label: '自动修复',
    description: '配置自动分析与修复流水线。自动分析是只读的；修复仍需在问题卡片上手动触发，修复提交后由独立只读验证会话核对，测试命令由插件实际执行。',
  },
]

export const CONFIG_GROUPS: GroupSpec[] = [
  {
    tab: 'bot',
    title: 'QQ 机器人',
    fields: [
      {
        path: 'qqEnabled',
        label: '启用 QQ 机器人',
        type: 'switch',
        hint: '默认启用。关闭并重载后停止收发 QQ 消息，仍可查看历史问题。',
        reloadRequired: true,
      },
      {
        path: 'appId',
        label: 'AppID',
        type: 'text',
        placeholder: '留空则读 QQBOT_APP_ID 或 .env',
        hint: '优先级：这里填的 > 进程环境变量 > .env 文件。',
        reloadRequired: true,
      },
      {
        path: 'clientSecret',
        label: 'AppSecret',
        type: 'secret',
        placeholder: '留空则读 QQBOT_CLIENT_SECRET 或 .env',
        hint: '会以明文写进 profile 的 cordis.patch.yml，更稳妥的做法仍然是用 .env。',
        reloadRequired: true,
      },
    ],
  },
  {
    tab: 'bot',
    title: 'QQ 群聊',
    fields: [
      { path: 'allowedGroups', label: '群白名单', type: 'lines', hint: '一行一个 group_openid；留空表示不限制。' },
      { path: 'replyPrefix', label: '回复前缀', type: 'text' },
    ],
  },
  {
    tab: 'bot',
    title: '企业微信智能机器人',
    fields: [
      {
        path: 'wecomEnabled', label: '启用企业微信机器人', type: 'switch', reloadRequired: true,
        hint: '默认关闭。请在企业微信中选择智能机器人的 API 模式，使用长连接。',
      },
      {
        path: 'wecomBotId', label: 'BotID', type: 'text', reloadRequired: true,
        placeholder: '留空则读 WECOM_BOT_ID 或 .env',
        hint: 'BotID 和 Secret 分别优先读取此处设置，其次读取环境变量，最后读取 .env。',
      },
      {
        path: 'wecomSecret', label: 'Secret', type: 'secret', reloadRequired: true,
        placeholder: '留空则读 WECOM_SECRET 或 .env',
        hint: '在此填写会将密钥以明文写入 profile 的 cordis.patch.yml。建议留空，改用环境变量 WECOM_SECRET。',
      },
      {
        path: 'wecomAllowedGroups', label: '企业微信群白名单', type: 'lines', reloadRequired: true,
        hint: '每行填写一个内部群 chatid；留空表示不限制群聊。仅接收群内 @机器人的消息。',
      },
      {
        path: 'wecomRespondToC2C', label: '允许企业微信私聊', type: 'switch', reloadRequired: true,
        hint: '默认关闭。开启后机器人也会处理私聊消息，群白名单不适用于私聊。',
      },
    ],
  },
  {
    tab: 'bot',
    title: '飞书自建应用机器人',
    fields: [
      {
        path: 'feishuEnabled', label: '启用飞书机器人', type: 'switch', reloadRequired: true,
        hint: '默认关闭。请为飞书企业自建应用开启机器人能力，使用长连接订阅 im.message.receive_v1。',
      },
      {
        path: 'feishuAppId', label: 'App ID', type: 'text', reloadRequired: true,
        placeholder: '留空则读 FEISHU_APP_ID 或 .env',
        hint: 'App ID 和 App Secret 分别优先读取此处设置，其次读取环境变量，最后读取 .env。',
      },
      {
        path: 'feishuAppSecret', label: 'App Secret', type: 'secret', reloadRequired: true,
        placeholder: '留空则读 FEISHU_APP_SECRET 或 .env',
        hint: '在此填写会将密钥以明文写入 profile 的 cordis.patch.yml。建议留空，改用环境变量 FEISHU_APP_SECRET。',
      },
      {
        path: 'feishuAllowedGroups', label: '飞书群白名单', type: 'lines', reloadRequired: true,
        hint: '每行填写一个群 chat_id；留空表示不限制群聊。仅处理群内 @本机器人的消息。',
      },
      {
        path: 'feishuRespondToC2C', label: '允许飞书私聊', type: 'switch', reloadRequired: true,
        hint: '默认关闭。开启后机器人也会处理私聊消息，群白名单不适用于私聊。',
      },
    ],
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
    title: '开关与分析',
    fields: [
      {
        path: 'autoFix.enabled',
        label: '启用流水线',
        type: 'switch',
        hint: '启用后才能运行自动分析与修复；启用时仓库地址必填。自动分析只读，修复仍需手动触发。',
      },
      {
        path: 'autoFix.autoAnalyze',
        label: '自动分析',
        type: 'select',
        options: [
          { value: 'all', label: '全部问题（默认）' },
          { value: 'high-bug', label: '仅高优先级 BUG' },
          { value: 'off', label: '关闭（只手动）' },
        ],
        hint: '新登记的问题是否自动开始只读分析。',
      },
      {
        path: 'autoFix.sddMode',
        label: 'SDD 模式',
        type: 'select',
        options: [
          { value: 'auto', label: '自动检测（默认）' },
          { value: 'off', label: '关闭' },
          { value: 'on', label: '强制开启' },
        ],
        hint: '目标仓库 Spec Kit 文档兼容：auto 按是否存在 .specify/ 自动检测；off 不读/不写/不要求 SDD 文档；on 强制写 specs/ 文档，但不会自动创建 .specify/。在每次分析开始时快照，修改只影响之后开始的分析。',
      },
      {
        path: 'autoFix.maxConcurrent',
        label: '自动分析并发上限',
        type: 'number',
        hint: '同时运行多少条自动分析，默认 1；手动分析和修复不计入。',
      },
    ],
  },
  {
    tab: 'autofix',
    title: '代码来源',
    fields: [
      { path: 'autoFix.repoUrl', label: '仓库地址', type: 'text', placeholder: 'git@github.com:owner/repo.git', hint: '启用流水线时必填；SSH 或 HTTPS 地址。' },
      { path: 'autoFix.baseBranch', label: '基线分支', type: 'text', placeholder: '留空读 origin/HEAD（通常 main）' },
      {
        path: 'autoFix.deployRef',
        label: '版本来源',
        type: 'select',
        options: [
          { value: 'latest-tag', label: '主分支最新 tag（默认）' },
          { value: 'latest-commit', label: '主分支最新提交' },
          { value: 'tag-pattern', label: '按 tag 正则匹配' },
        ],
        hint: '决定从哪个版本切出工作区。',
      },
      {
        path: 'autoFix.tagPattern',
        label: 'Tag 正则',
        type: 'text',
        placeholder: '例如 ^v\\d+\\.\\d+\\.\\d+$',
        visibleWhen: { path: 'autoFix.deployRef', equals: 'tag-pattern' },
        hint: '只在「按 tag 正则匹配」时生效，取匹配到的最新一个。',
      },
    ],
  },
  {
    tab: 'autofix',
    title: '交付与运行',
    fields: [
      {
        path: 'autoFix.prMode',
        label: 'PR 方式',
        type: 'select',
        options: [
          { value: 'gh', label: 'gh 命令行' },
          { value: 'api', label: 'GitHub REST API' },
          { value: 'compare-link', label: '只推送 + 比对链接' },
        ],
      },
      { path: 'autoFix.testCommand', label: '测试命令', type: 'text', placeholder: 'pnpm test', hint: '验证时由插件在工作区实际执行；留空表示未配置，总体最高为部分验证（需人工确认后才能发布）。' },
      { path: 'autoFix.mirrorDir', label: '镜像目录', type: 'text' },
      { path: 'autoFix.worktreeRoot', label: '工作区根目录', type: 'text' },
    ],
  },
]

const TAB_BY_PATH = new Map<string, SettingsTabKey>(
  CONFIG_GROUPS.flatMap((group) => group.fields.map((field) => [field.path, group.tab] as const)),
)

// DSH 从 value 中移除 role=secret。仅为与已投影 ID 配对的三个已声明字段建立只写槽位。
const SECRET_IDS = new Map([
  ['clientSecret', 'appId'], ['wecomSecret', 'wecomBotId'], ['feishuAppSecret', 'feishuAppId'],
])

export function settingsValues(source: Record<string, unknown>) {
  const values = { ...source }
  for (const [key, id] of SECRET_IDS) {
    if (typeof source[id] === 'string') values[key] = ''
    else delete values[key]
  }
  return values
}

export function settingsOps(values: Record<string, unknown>, draft: Record<string, unknown>) {
  return Object.entries(draft).flatMap(([key, input]) => {
    if (!TAB_BY_PATH.has(key) || readPath(values, key) === undefined) return []
    const secret = SECRET_IDS.has(key)
    const value = secret && typeof input === 'string' ? input.trim() : input
    if (secret && (typeof value !== 'string' || !value)) return []
    return [{ op: 'set' as const, path: key.split('.'), value }]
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

/** 条件字段是否应该显示。传入 valueOf 是为了让草稿里的选择也能立即影响可见性。 */
export function isFieldVisible(field: FieldSpec, valueOf: (path: string) => unknown): boolean {
  return field.visibleWhen === undefined || valueOf(field.visibleWhen.path) === field.visibleWhen.equals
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
  const autoFixEnabled = valueOf('autoFix.enabled') === true
  const repoUrl = valueOf('autoFix.repoUrl')
  const deployRef = valueOf('autoFix.deployRef')
  const tagPattern = valueOf('autoFix.tagPattern')

  if (autoFixEnabled && (typeof repoUrl !== 'string' || repoUrl.trim().length === 0)) {
    errors['autoFix.repoUrl'] = '启用流水线时必须填写仓库地址'
  }
  if (deployRef === 'tag-pattern'
    && (typeof tagPattern !== 'string' || tagPattern.trim().length === 0)) {
    errors['autoFix.tagPattern'] = '选择「按 tag 正则匹配」时必须填写正则'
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
