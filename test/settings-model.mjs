/**
 * 设置表单结构/纯逻辑测试，不依赖浏览器或 React。
 * 运行：node test/settings-model.mjs
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as model from '../src/client/configModel.ts'
import {
  asLines,
  CONFIG_GROUPS,
  parseLines,
  readPath,
  SETTINGS_TABS,
  summarizeSettingsTabs,
  tabForPath,
  validateSettings,
  valuesEqual,
} from '../src/client/configModel.ts'

const checks = []
function check(name, fn) { checks.push([name, fn]) }
const valueOf = (values) => (path) => values[path]

check('024 方案会话仅提交已保存的项目 ID，防止重复创建，成功后跳转一次', async () => {
  const calls = [], opened = [], lock = {}
  const ctx = { get: key => key === 'uiWorkspace' ? { openSession: id => opened.push(id) } : undefined }
  const projectId = 'project-24'
  const post = async (url, init) => {
    calls.push([url, init.method, JSON.parse(init.body)])
    return Response.json({ sessionId: 'session-23' })
  }
  const start = () => model.openEnvironmentSession(ctx, projectId, lock, post)
  await assert.rejects(model.openEnvironmentSession(ctx, '', lock, post), /保存项目/)
  assert.deepEqual(await Promise.all([start(), start()]), [true, false])
  assert.deepEqual(calls, [['/dsh-spec-robot/projects/test-environment', 'POST', { projectId }]])
  assert.deepEqual(opened, ['session-23'])
  assert.equal(lock.current, undefined)
})

check('023 导航不可用不创建，投递失败不跳转，跳转失败保留会话标识', async () => {
  const source = 'saved-project', lock = {}
  const ctx = { get: () => ({ openSession() { throw new Error('private') } }) }
  let requests = 0
  const create = async () => { requests++; return Response.json({ sessionId: 'session-23' }) }
  await assert.rejects(model.openEnvironmentSession(undefined, source, lock, create), /不支持/)
  assert.equal(requests, 0)
  await assert.rejects(model.openEnvironmentSession(ctx, source, lock, async () =>
    Response.json({ error: '投递失败' }, { status: 503 })), /投递失败/)
  await assert.rejects(model.openEnvironmentSession(ctx, source, lock, create), /session-23/)
  assert.equal(requests, 1)
  assert.equal(await model.openEnvironmentSession(ctx, source, lock, () => { lock.current.abort(); return create() }), false)
  await assert.rejects(model.openEnvironmentSession(ctx, source, lock, async () => {
    lock.current.abort('timeout'); throw new Error('cancelled')
  }), /超时/)
  assert.equal(lock.current, undefined)
})

check('024 只有旧版已配置项目改填新路径才需要单独切换，旧 Host 不显示迁移', () => {
  const old = { layoutSupported: true, autoFix: { localPath: '/source', repoUrl: '', codePath: '/old' } }
  assert.equal(model.projectLayoutMode(old, ' /new '), 'migrate')
  assert.equal(model.projectLayoutMode(old, ' /old '), 'legacy')
  assert.equal(model.projectLayoutMode({ ...old, autoFix: { ...old.autoFix, codePath: 'D:\\Code' } }, 'd:/code/'), 'legacy')
  assert.equal(model.projectLayoutMode(old, ''), 'legacy')
  assert.equal(model.projectLayoutMode({ ...old, layoutSupported: undefined }, '/new'), 'unsupported')
  assert.equal(model.projectLayoutMode({ ...old, autoFix: { ...old.autoFix, layoutVersion: 2 } }, '/new'), 'direct')
  assert.equal(model.projectLayoutMode({ ...old, autoFix: { ...old.autoFix, localPath: '' } }, '/new'), 'migrate')
  assert.equal(model.projectLayoutMode({ ...old, autoFix: { repoUrl: '', localPath: '', codePath: '' } }, '/new'), 'direct')
  assert.equal(model.projectLayoutMode(undefined, '/new'), 'direct')
})

check('015 浏览调用宿主目录选择器，取消不回填，失败可手输', async () => {
  const service = { path: 'D:\\代码 空格', async pickDirectory() { return this.path } }
  const ctx = { get: key => key === 'uiWorkspace' ? service : undefined }
  assert.equal(await model.pickProjectDirectory(ctx), service.path)
  service.path = null
  assert.equal(await model.pickProjectDirectory(ctx), null)
  await assert.rejects(model.pickProjectDirectory(undefined), /手动输入/)
  service.pickDirectory = async () => { throw new Error('test') }
  await assert.rejects(model.pickProjectDirectory(ctx), /手动输入/)
})

check('015 问题面板与插件设置均接入浏览；两个目标独立且保留旧 Host 限制', () => {
  const ui = name => readFileSync(new URL(`../src/client/${name}.tsx`, import.meta.url), 'utf8')
  assert.equal(ui('index').match(/<DirectoryContext.Provider/g)?.length, 2)
  const editor = ui('ProjectEditor')
  assert.match(editor, /browse\('localPath'\)/)
  assert.match(editor, /browse\('codePath'\)/)
  assert.match(editor, /disabled=\{[^}]*!supportsCodePath[^}]*\}[^>]*loading=/)
})

check('014 生成说明仅发送仓库来源和基线，拒绝空白、超长、失效结果', () => {
  const fix = { repoUrl: ' https://example.org/team/app.git ', localPath: ' ', baseBranch: ' main ', testCommand: 'private' }
  assert.deepEqual(model.descriptionSource(fix), { repoUrl: 'https://example.org/team/app.git', localPath: '', baseBranch: 'main' })
  const source = model.descriptionSource(fix)
  const draft = { autoFix: fix, description: '旧说明', name: '新改名' }
  assert.deepEqual(model.applyDescription(draft, source, '旧说明', '  自动生成  '), { ...draft, description: '自动生成' })
  for (const invalid of ['', '   ', null, 0, '字'.repeat(501)]) {
    assert.equal(model.applyDescription(draft, source, '旧说明', invalid), draft)
  }
  assert.equal(model.applyDescription(draft, source, '', '旧请求'), draft)
  for (const field of ['repoUrl', 'localPath', 'baseBranch']) {
    assert.equal(model.applyDescription(draft, { ...source, [field]: 'changed' }, '旧说明', '旧请求'), draft)
  }
})

check('014 项目编辑、路由与卡片均说明生成和智能归属边界', () => {
  const ui = name => readFileSync(new URL(`../src/client/${name}.tsx`, import.meta.url), 'utf8')
  const editor = ui('ProjectEditor')
  assert.match(editor, /\/dsh-spec-robot\/projects\/description/)
  assert.match(editor, /向问题分类模型发送基线 README 摘选/)
  assert.match(editor, /发送项目说明和反馈正文/)
  assert.match(editor, /confirm\(.*替换/)
  assert.match(ui('RouteEditor'), /已保存的项目说明/)
  assert.match(ui('IssuePanel'), /issue\.routingSource === 'description'.*智能归属/)
})

check('项目接口 405 和旧快照不能当成空仓库配置供编辑', () => {
  assert.match(model.projectReadError(405), /重载/)
  assert.equal(model.projectReadError(403), 'HTTP 403')
  const project = { id: 'default', name: 'A', archived: false }
  const board = { projects: [project], botProjects: {} }
  assert.equal(model.hasProjectSettings(board), false)
  assert.equal(model.hasProjectSettings({ ...board, projects: [{ ...project, ready: false, autoFix: {} }] }), false)
  assert.equal(model.hasProjectSettings({ ...board, projects: [{ ...project, ready: false, autoFix: { enabled: false, repoUrl: '', localPath: '' } }] }), true)
  assert.equal(model.projectStatus(project, true), '配置不可用')
})

check('新建在抽屉正文，标题栏留出空间，默认绑定不是解除动作', () => {
  const ui = name => readFileSync(new URL(`../src/client/${name}.tsx`, import.meta.url), 'utf8')
  const manager = ui('ProjectManager')
  assert.ok(!manager.includes('extra={') && manager.includes('>新建项目</Button>'))
  assert.ok(manager.includes('默认项目') && !manager.includes('（解除绑定）'))
  for (const name of ['ProjectManager', 'ProjectEditor', 'SettingsDrawer', 'SpecChanges', 'RouteEditor']) {
    assert.match(ui(name), /rootStyle=\{drawerInset\}/)
  }
})

const bot = { id: 'one', platform: 'qq', name: '客服', enabled: true, accountId: '101',
  configured: true, respondToC2C: false, allowedGroups: ['a', 'b'], status: 'ready' }

check('013 旧绑定单项、隐式默认、显式清空及多选反查互不混用', () => {
  const data = { botProjects: { one: 'a', two: 'b' }, botRoutes: {
    two: { projectIds: [], defaultProjectId: null, groups: [] },
    three: { projectIds: ['a', 'b'], defaultProjectId: 'b', groups: [] },
  } }
  assert.deepEqual(model.routeForBot(data, 'one').projectIds, ['a'])
  assert.deepEqual(model.routeForBot(data, 'two').projectIds, [])
  assert.deepEqual(model.routeForBot(data, 'four').projectIds, ['default'])
  const bots = ['one', 'two', 'three', 'four'].map(id => ({ ...bot, id }))
  assert.deepEqual(model.relatedBots(data, bots, 'a'), ['one', 'three'])
  assert.deepEqual(model.relatedBots(data, bots, 'default'), ['four'])
  assert.equal(model.hasRouting({ botProjects: {} }), false)
  assert.equal(model.hasRouting(data), true)
})

check('013 取消项目清除失效默认项、保留空群待修正；不修改保存快照', () => {
  const old = { projectIds: ['a','b'], defaultProjectId: 'b', groups: [{groupId:'group', projectIds:['b']}] }
  const next = model.changeProjects(old, ['a'])
  assert.equal(next.defaultProjectId, null)
  assert.deepEqual(next.groups[0].projectIds, [])
  assert.deepEqual(old.groups[0].projectIds, ['b'])
  assert.match(model.routeError(next), /群/)
  assert.match(model.routeError({ ...old, groups: [...old.groups, { groupId: ' group ', projectIds:['a'] }] }), /重复/)
  assert.match(model.routeError({ ...old, groups: [{ groupId:' ', projectIds:['a'] }] }), /群/)
  assert.equal(model.routeError({ projectIds: [], defaultProjectId: null, groups: [] }), '')
})

check('编辑草稿不回填密码，不发送诊断字段；空白密码保留', () => {
  const draft = model.botDraft({ ...bot, secret: 'not-for-display' })
  assert.equal(draft.secret, '')
  assert.equal(draft.groups, 'a\nb')
  const save = model.botSave({ ...draft, secret: '   ' })
  assert.deepEqual(save, { action: 'save', bot: { id: 'one', name: '客服', platform: 'qq',
    enabled: true, accountId: '101', respondToC2C: false, allowedGroups: ['a', 'b'] } })
})

check('旧渠道字段即使还在快照也不能从共享设置写入', () => {
  const data = { appId: 'id', clientSecret: 'x', wecomEnabled: true, feishuAppId: 'id', replyPrefix: 'ok' }
  assert.deepEqual(model.settingsOps(data, data), [{ op: 'set', path: ['replyPrefix'], value: 'ok' }])
  assert.deepEqual(model.settingsOps({}, data), [])
})

check('三个设置 tab 的顺序与名称固定', () => {
  assert.deepEqual(
    SETTINGS_TABS.map((tab) => [tab.key, tab.label]),
    [['bot', '机器人接入'], ['issues', '问题记录'], ['autofix', '自动修复']],
  )
})

for (const platform of ['qq', 'wecom', 'feishu']) {
  check(`新增 ${platform} 只提交实例字段，白名单去重，默认不开放私聊`, () => {
    const draft = { ...model.botDraft(), platform, name: ' A ', accountId: ' abc ', secret: ' replacement ', groups: 'A,B,A' }
    assert.deepEqual(model.botSave(draft), { action: 'save', bot: {
      platform, name: 'A', accountId: 'abc', secret: 'replacement', allowedGroups: ['A', 'B'],
      enabled: true, respondToC2C: false,
    } })
  })
}

check('每个字段只属于一个 tab，自动修复仅保留本机设置', () => {
  const paths = []
  const counts = { bot: 0, issues: 0, autofix: 0 }
  for (const group of CONFIG_GROUPS) {
    for (const field of group.fields) {
      paths.push(field.path)
      counts[group.tab] += 1
      assert.equal(tabForPath(field.path), group.tab, `${field.path} 的 tab 归属不一致`)
    }
  }
  assert.equal(new Set(paths).size, paths.length, '字段路径不应重复')
  assert.deepEqual(counts, { bot: 1, issues: 7, autofix: 2 })
  assert.deepEqual(paths.filter(p => p.startsWith('autoFix.')), [
    'autoFix.enabled', 'autoFix.maxConcurrent',
  ])
})

check('012 旧快照中的项目专属字段不能被全局设置写回', () => {
  const autoFix = { enabled: false, repoUrl: '', deployRef: 'tag-pattern', sddMode: 'auto', autoAnalyze: 'off',
    baseBranch: '', tagPattern: '', prMode: 'api', testCommand: '', localPath: '', testTimeoutSec: 300 }
  const draft = Object.fromEntries(Object.keys(autoFix).map(key => [`autoFix.${key}`, true]))
  assert.deepEqual(model.settingsOps({ autoFix }, draft), [{ op: 'set', path: ['autoFix', 'enabled'], value: true }])
  assert.deepEqual(validateSettings(path => readPath({ autoFix: { ...autoFix, enabled: true } }, path)), {})
})

check('012 并发数与 Host 一致，未投影时不校验', () => {
  assert.deepEqual(validateSettings(valueOf({})), {})
  assert.deepEqual(validateSettings(valueOf({ 'autoFix.maxConcurrent': 2 })), {})
  for (const value of [0, -1, 1.5, null]) {
    assert.match(validateSettings(valueOf({ 'autoFix.maxConcurrent': value }))['autoFix.maxConcurrent'], /正整数/)
  }
})

check('012 项目修复状态区分暂停、未配置、停用、归档和就绪', () => {
  const project = { archived: false, ready: true, autoFix: { enabled: true, localPath: '/code' } }
  assert.equal(model.projectStatus(project, true), '已就绪')
  assert.equal(model.projectStatus(project, false), '全局暂停')
  assert.equal(model.projectStatus({ ...project, archived: true }, true), '已归档')
  assert.equal(model.projectStatus({ ...project, autoFix: { enabled: true } }, true), '未配置仓库')
  assert.equal(model.projectStatus({ ...project, autoFix: { repoUrl: 'remote', enabled: false } }, true), '已停用')
  assert.equal(model.projectStatus({ ...project, ready: false, analysisReady: true, autoFix: { repoUrl: 'remote', enabled: false } }, true), '仅手动分析')
  assert.equal(model.projectStatus({ ...project, ready: false }, true), '未就绪')
})

check('tab 上的未保存数量与校验错误按字段路径汇总', () => {
  const states = summarizeSettingsTabs(
    ['appId', 'replyPrefix', 'autoFix.enabled'],
    { 'autoFix.maxConcurrent': '请输入正整数' },
  )
  assert.deepEqual(states, {
    bot: { dirty: 1, invalid: false },
    issues: { dirty: 0, invalid: false },
    autofix: { dirty: 1, invalid: true },
  })
})

check('草稿值与宿主值一致时不算未保存（数组按内容比较）', () => {
  assert.equal(valuesEqual('abc', 'abc'), true)
  assert.equal(valuesEqual('abc', 'abcd'), false)
  assert.equal(valuesEqual(['bug', 'optimization'], ['bug', 'optimization']), true)
  assert.equal(valuesEqual(['bug'], ['bug', 'optimization']), false)
  assert.equal(valuesEqual(['bug'], 'bug'), false)
  assert.equal(valuesEqual(true, true), true)
})

check('路径读写与列表字段转换保持原语义', () => {
  assert.equal(readPath({ autoFix: { repoUrl: 'git@example.com:o/r.git' } }, 'autoFix.repoUrl'), 'git@example.com:o/r.git')
  assert.equal(readPath(null, 'autoFix.repoUrl'), undefined)
  assert.equal(asLines(['bug', 'optimization']), 'bug\noptimization')
  assert.deepEqual(parseLines('bug, optimization\nbug\n\n'), ['bug', 'optimization'])
})

let failed = 0
for (const [name, fn] of checks) {
  try {
    await fn()
    console.log(`PASS  ${name}`)
  } catch (error) {
    failed += 1
    console.log(`FAIL  ${name}\n      ${error instanceof Error ? error.message : String(error)}`)
  }
}
console.log(`\n${checks.length - failed}/${checks.length} passed`)
process.exit(failed === 0 ? 0 : 1)
