import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import * as model from '../src/client/panelModel.ts'
import test from 'node:test'
import {
  DEFAULT_ID, DEFAULT_PANEL, ICONS, changePanels, panelError, panelIssues, panelProjects, readPanels, writePanels,
} from '../src/client/panelModel.ts'
import { filterBoard, UNASSIGNED } from '../src/client/pipelineView.ts'

const a = randomUUID(), b = randomUUID(), c = randomUUID()
const projects = ['default', a, b, c].map(id => ({ id, name: id, archived: false }))
const issues = [
  { id: 1, status: 'open', platform: 'qq' }, // 缺字段的旧问题属于默认项目，不是待分配
  { id: 2, projectId: 'default', status: 'doing', platform: 'qq' },
  { id: 3, projectId: a, status: 'open', platform: 'qq' },
  { id: 4, projectId: b, status: 'review', platform: 'feishu' },
  { id: 5, projectId: c, status: 'done', platform: 'wecom' },
  { id: 6, projectId: null, status: 'open', platform: 'qq' },
]
const ids = rows => rows.map(row => row.id)
function makePanel(overrides = {}) {
  return {
    id: `${DEFAULT_ID}-${randomUUID()}`, title: '移动端', pageTitle: '移动端反馈', icon: ICONS[0],
    order: 20, projectIds: [a, b], includeUnassigned: false, ...overrides,
  }
}

test('016 可留空或清除，混合旧 Emoji 与线框图标重读不丢失面板', () => {
  assert.equal(DEFAULT_PANEL.icon, 'BugOutlined')
  const rows = [{ ...DEFAULT_PANEL, icon: '🐞' }, makePanel({ icon: 'RobotOutlined' }), makePanel({ title: '空', icon: '' })]
  assert.deepEqual(readPanels({ getItem: () => JSON.stringify(rows) }), rows)
  assert.equal(changePanels(rows, rows[1].id, { ...rows[1], icon: '' })[1].icon, '')
  for (const icon of ['🐞','📋','📊','🤖','🛒','🧰','💡','🚀','🔧','📱','🎯','📦']) assert.equal(panelError(makePanel({ icon }), []), '')
  assert.equal(model.panelInitial('  商城'), '商')
  assert.equal(model.panelInitial('👩‍💻研发'), '👩‍💻')
})

test('016 中英文搜索和分类取交集，图标均有对应组件', () => {
  assert.ok(ICONS.length >= 80 && ICONS.length <= 120)
  assert.equal(new Set(ICONS).size, ICONS.length)
  assert.ok(model.searchIcons('  ROBOT ').includes('RobotOutlined'))
  assert.ok(model.searchIcons('机器人').includes('RobotOutlined'))
  assert.ok(model.searchIcons('代码', '开发').includes('CodeOutlined'))
  assert.deepEqual(model.searchIcons('CodeOutlined', '文件'), [])
  assert.deepEqual(model.searchIcons('不存在的图标'), [])
  const source = readFileSync(new URL('../src/client/PanelIcons.tsx', import.meta.url), 'utf8')
  for (const key of ICONS) {
    assert.match(key, /Outlined$/)
    assert.ok(source.includes(key), key)
  }
})

test('016 面板管理只显示本页项目，关联和移出不影响其他面板和原数据', () => {
  const left = makePanel(), right = makePanel({ title: '其他', projectIds: [b, c] })
  const before = structuredClone({ projects, issues, left, right })
  const updated = model.linkProjects(left, [c, b])
  assert.deepEqual(ids(panelProjects(updated, projects)), [a, b, c])
  const after = model.unlinkProject(updated, b)
  assert.deepEqual(ids(panelProjects(after, projects)), [a, c])
  assert.deepEqual(ids(panelProjects(right, projects)), [b, c])
  assert.deepEqual({ projects, issues, left, right }, before)
  assert.equal(model.linkProjects(DEFAULT_PANEL, [a]), DEFAULT_PANEL)
  assert.throws(() => model.unlinkProject(DEFAULT_PANEL, a))
})

test('016 单项目与待分配不保留隐藏筛选，新增后可恢复多项目', () => {
  const one = makePanel({ projectIds: [a] })
  assert.equal(model.showProjectFilter(one, 1), false)
  assert.throws(() => model.unlinkProject(one, a))
  const mixed = { ...one, includeUnassigned: true }
  assert.equal(model.showProjectFilter(mixed, 1), true)
  const pool = model.unlinkProject(mixed, a)
  assert.equal(model.showProjectFilter(pool, 0), false)
  assert.deepEqual(panelProjects(pool, projects), [])
  assert.deepEqual(model.linkProjects(pool, [c]).projectIds, [c])
})

test('016 并发新增时只自动加入本次创建的项目，匹配失败不误选', () => {
  const incoming = [...projects, { id: 'new', name: '商城' }, { id: 'other', name: '后台' }]
  assert.equal(model.createdProjectId(projects, incoming, ' 商城 '), 'new')
  assert.throws(() => model.createdProjectId(projects, incoming, a))
  assert.throws(() => model.createdProjectId(projects, incoming, '未知'))
})

test('016 原入口稳定，新增后改名和排序不改变身份，删除不修改问题或项目', () => {
  const before = structuredClone({ issues, projects })
  assert.equal(DEFAULT_ID, 'dsh-spec-robot-issues')
  assert.equal(DEFAULT_PANEL.id, DEFAULT_ID)
  const panel = makePanel()
  const added = changePanels([DEFAULT_PANEL], null, panel)
  assert.equal(added.length, 2)
  const edit = { ...panel, title: '产品', pageTitle: '', order: 0, icon: ICONS.at(-1), projectIds: [b] }
  const edited = changePanels(added, panel.id, edit)
  assert.deepEqual(edited.find(p => p.id === panel.id), edit)
  assert.deepEqual(changePanels(edited, edit.id, null), [DEFAULT_PANEL])
  assert.deepEqual({ issues, projects }, before)
})

test('016 不可删除默认入口、覆盖其他槽位、重复新增或替换编辑对象身份', () => {
  const panel = makePanel()
  const panels = [DEFAULT_PANEL, panel]
  assert.throws(() => changePanels(panels, DEFAULT_ID, null))
  assert.throws(() => changePanels(panels, null, { ...panel, title: '重用 ID' }))
  assert.throws(() => changePanels(panels, null, makePanel({ id: 'plugins', title: '冒用入口' })))
  assert.throws(() => changePanels(panels, panel.id, makePanel({ title: '不同 ID' })))
  assert.throws(() => changePanels(panels, makePanel().id, null))
})

test('016 标题、图标、顺序及范围校验；同 ID 编辑不算重复，仅待分配可保存', () => {
  const panel = makePanel()
  const panels = [DEFAULT_PANEL, panel]
  assert.equal(panelError(panel, panels), '')
  assert.equal(panelError({ ...panel, order: 99, projectIds: [], includeUnassigned: true }, panels), '')
  for (const patch of [
    { title: '   ' }, { title: DEFAULT_PANEL.title }, { icon: 'not-an-icon' },
    { order: -1 }, { order: 100 }, { order: 2.5 }, { projectIds: [] },
  ]) {
    const invalid = { ...panel, ...patch }
    assert.ok(panelError(invalid, panels), JSON.stringify(patch))
    assert.throws(() => changePanels(panels, panel.id, invalid))
  }
})

test('016 编辑后的配置可重读；缺失、损坏、读取受限回退，写入失败必须可见', () => {
  const data = new Map()
  const storage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) }
  assert.deepEqual(readPanels(storage), [DEFAULT_PANEL])
  const panel = makePanel()
  const renamed = { ...DEFAULT_PANEL, title: '全部反馈', pageTitle: '反馈总览' }
  const panels = changePanels(changePanels([DEFAULT_PANEL], DEFAULT_ID, renamed), null, panel)
  writePanels(storage, panels)
  assert.deepEqual(readPanels(storage), panels)
  assert.deepEqual(readPanels(storage).find(p => p.id === DEFAULT_ID), renamed)
  for (const text of ['{', 'null', '[]', '{}', '[{"id":"plugins"}]',
    JSON.stringify([panel]), JSON.stringify([...panels, panel]),
    JSON.stringify([DEFAULT_PANEL, { ...panel, id: 'plugins' }])]) {
    assert.deepEqual(readPanels({ getItem: () => text }), [DEFAULT_PANEL])
  }
  const denied = () => { throw new Error('storage unavailable') }
  assert.deepEqual(readPanels({ getItem: denied }), [DEFAULT_PANEL])
  assert.throws(() => writePanels({ setItem: denied }, panels))
})

test('016 两个视图共享同一问题，来源/状态/项目计数与清空筛选不越界', () => {
  const left = makePanel(), right = makePanel({ title: '测试', projectIds: [b, c], includeUnassigned: true })
  assert.deepEqual(ids(panelProjects(left, projects)), [a, b])
  assert.deepEqual(ids(panelProjects(right, projects)), [b, c])
  const first = panelIssues(left, issues), second = panelIssues(right, issues)
  assert.deepEqual(ids(first), [3, 4])
  assert.deepEqual(ids(second), [4, 5, 6])
  assert.deepEqual(ids(filterBoard(first, 'qq', 'open', a).issues), [3])
  assert.deepEqual(filterBoard(first, '', 'all', c).issues, [])
  const cleared = filterBoard(first, '', 'all', '')
  assert.deepEqual(cleared.counts, { all: 2, open: 1, doing: 0, review: 1, done: 0 })
  assert.deepEqual(ids(cleared.issues), [4, 3])
  assert.equal(cleared.unassigned, 0)
  assert.equal(filterBoard(second, '', 'all').unassigned, 1)
  assert.deepEqual(ids(filterBoard(second, '', 'all', UNASSIGNED).issues), [6])
})

test('016 缺项目字段回落默认；仅待分配与缺失项目不得扩展到全部项目', () => {
  assert.deepEqual(ids(panelIssues(makePanel({ projectIds: ['default'] }), issues)), [1, 2])
  const pool = makePanel({ projectIds: [], includeUnassigned: true })
  assert.deepEqual(panelProjects(pool, projects), [])
  assert.deepEqual(ids(panelIssues(pool, issues)), [6])
  const missing = makePanel({ projectIds: [randomUUID()] })
  assert.deepEqual(panelIssues(missing, issues), [])
  assert.deepEqual(panelProjects(missing, projects), [])
})

test('017 多项目问题按可见任务投影，计数只算一条且筛选不会恢复面板外任务', () => {
  const rows = [{ id: 11, projectId: a, status: 'doing', platform: 'qq', tasks: [
    { projectId: a, status: 'open', assignment: '折叠通知' },
    { projectId: b, status: 'done', assignment: '批量更新已读', pipeline: { status: 'verified' } },
    { projectId: c, status: 'review', assignment: '审计接口' },
  ] }]
  const original = structuredClone(rows)
  const restricted = panelIssues(makePanel({ projectIds: [b, c] }), rows)
  assert.deepEqual(restricted[0].tasks, rows[0].tasks.slice(1))
  assert.equal(restricted[0].projectId, b)
  assert.equal(restricted[0].status, 'review')
  assert.equal(filterBoard(restricted, '', 'all', a).counts.all, 0)
  assert.equal(filterBoard(restricted, '', 'all', UNASSIGNED).counts.all, 0)
  assert.equal(filterBoard(restricted, '', 'review').counts.review, 1)
  const one = filterBoard(restricted, 'qq', 'done', b)
  assert.deepEqual(one.counts, { all: 1, open: 0, doing: 0, review: 0, done: 1 })
  assert.deepEqual(one.issues[0].tasks, [rows[0].tasks[1]])
  assert.equal(filterBoard(restricted, '', 'done', c).issues.length, 0)
  assert.equal(filterBoard(restricted, '', 'review', c).issues[0].projectId, c)
  assert.equal(filterBoard(restricted, 'wecom', 'all').counts.all, 0)
  assert.equal(filterBoard(panelIssues(DEFAULT_PANEL, rows), '', 'all').counts.all, 1)
  assert.equal(panelIssues(makePanel({ projectIds: [], includeUnassigned: true }), rows).length, 0)
  assert.equal(panelIssues(makePanel({ projectIds: [b] }), rows)[0].status, 'done')
  assert.deepEqual(rows, original)
})

test('016 全部项目自动包含新增项目；待分配可独立排除', () => {
  const all = makePanel({ projectIds: null })
  const future = randomUUID()
  const rows = [...issues, { id: 7, projectId: future, status: 'open', platform: 'qq' }]
  assert.deepEqual(ids(panelProjects(all, [...projects, { id: future }])), [...ids(projects), future])
  assert.deepEqual(ids(panelIssues(all, rows)), [1, 2, 3, 4, 5, 7])
  assert.deepEqual(ids(panelIssues({ ...all, includeUnassigned: true }, rows)), ids(rows))
})
