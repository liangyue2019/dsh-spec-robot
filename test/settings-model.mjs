/**
 * 设置表单结构/纯逻辑测试，不依赖浏览器或 React。
 * 运行：node test/settings-model.mjs
 */
import assert from 'node:assert/strict'
import * as model from '../src/client/configModel.ts'
import {
  asLines,
  CONFIG_GROUPS,
  isFieldVisible,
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

const bot = { id: 'one', platform: 'qq', name: '客服', enabled: true, accountId: '101',
  configured: true, respondToC2C: false, allowedGroups: ['a', 'b'], status: 'ready' }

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

check('每个字段只属于一个 tab，三块分别有 1 / 7 / 12 个字段', () => {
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
  assert.deepEqual(counts, { bot: 1, issues: 7, autofix: 12 })
})

check('autoFix.sddMode 属于 autofix tab，三选项 auto/off/on，提示不自动创建 .specify/', () => {
  const field = CONFIG_GROUPS
    .flatMap((group) => group.fields)
    .find((entry) => entry.path === 'autoFix.sddMode')
  assert.ok(field, '缺少 autoFix.sddMode 字段定义')
  assert.equal(tabForPath('autoFix.sddMode'), 'autofix')
  assert.equal(field.type, 'select')
  assert.equal(field.label, 'SDD 模式')
  assert.deepEqual(field.options.map((option) => option.value), ['auto', 'off', 'on'])
  assert.match(field.options.find((option) => option.value === 'auto').label, /自动检测/)
  assert.match(field.options.find((option) => option.value === 'off').label, /关闭/)
  assert.match(field.options.find((option) => option.value === 'on').label, /强制开启/)
  assert.match(field.hint, /\.specify\//)
  assert.match(field.hint, /不会自动创建|不创建/)
  const autofixFields = CONFIG_GROUPS.filter((group) => group.tab === 'autofix').flatMap((group) => group.fields)
  assert.equal(autofixFields.filter((entry) => entry.path === 'autoFix.sddMode').length, 1)
})

check('自动修复的两个条件必填项只在对应条件下报错', () => {
  assert.deepEqual(validateSettings(valueOf({})), {})
  assert.deepEqual(
    validateSettings(valueOf({ 'autoFix.enabled': true, 'autoFix.repoUrl': '   ' })),
    { 'autoFix.repoUrl': '启用流水线时必须填写仓库地址' },
  )
  assert.deepEqual(
    validateSettings(valueOf({ 'autoFix.enabled': true, 'autoFix.repoUrl': 'git@example.com:o/r.git' })),
    {},
  )
  assert.deepEqual(
    validateSettings(valueOf({ 'autoFix.enabled': false, 'autoFix.deployRef': 'tag-pattern' })),
    { 'autoFix.tagPattern': '选择「按 tag 正则匹配」时必须填写正则' },
  )
  assert.deepEqual(
    validateSettings(valueOf({
      'autoFix.enabled': false,
      'autoFix.deployRef': 'tag-pattern',
      'autoFix.tagPattern': '^v\\d+\\.\\d+\\.\\d+$',
    })),
    {},
  )
})

check('Tag 正则字段随草稿里的版本来源立即显示或隐藏', () => {
  const tagPattern = CONFIG_GROUPS
    .flatMap((group) => group.fields)
    .find((field) => field.path === 'autoFix.tagPattern')
  assert.ok(tagPattern, '缺少 Tag 正则字段定义')
  assert.equal(isFieldVisible(tagPattern, valueOf({ 'autoFix.deployRef': 'latest-tag' })), false)
  assert.equal(isFieldVisible(tagPattern, valueOf({ 'autoFix.deployRef': 'tag-pattern' })), true)
})

check('tab 上的未保存数量与校验错误按字段路径汇总', () => {
  const states = summarizeSettingsTabs(
    ['appId', 'replyPrefix', 'autoFix.repoUrl'],
    { 'autoFix.repoUrl': '启用流水线时必须填写仓库地址' },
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
