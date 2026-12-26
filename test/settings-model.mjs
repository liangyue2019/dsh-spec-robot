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

check('脱敏快照仍为三个已投影的账号提供只写密码框，不暴露宿主值', () => {
  const source = { appId: '', wecomBotId: '', feishuAppId: '', clientSecret: 'not-for-display' }
  const values = model.settingsValues(source)
  for (const key of ['clientSecret', 'wecomSecret', 'feishuAppSecret']) assert.equal(values[key], '')
  assert.equal(source.clientSecret, 'not-for-display')
  assert.deepEqual(model.settingsValues({ appId: '' }), { appId: '', clientSecret: '' })
  assert.deepEqual(model.settingsValues({}), {})
})

check('改 ID、空白、清空新输入不写密钥，替换只提交对应一项', () => {
  const values = model.settingsValues({ appId: '', wecomBotId: '', feishuAppId: '' })
  assert.deepEqual(model.settingsOps(values, { appId: 'id', clientSecret: '', wecomSecret: '   ', issueRoute: '/' }),
    [{ op: 'set', path: ['appId'], value: 'id' }])
  for (const key of ['clientSecret', 'wecomSecret', 'feishuAppSecret']) {
    assert.deepEqual(model.settingsOps(values, { [key]: ' replacement ' }), [{ op: 'set', path: [key], value: 'replacement' }])
    assert.deepEqual(model.settingsOps({}, { [key]: 'replacement' }), [])
  }
})

check('三个设置 tab 的顺序与名称固定', () => {
  assert.deepEqual(
    SETTINGS_TABS.map((tab) => [tab.key, tab.label]),
    [['bot', '机器人接入'], ['issues', '问题记录'], ['autofix', '自动修复']],
  )
})

check('006 QQ 开关独立可见，说明默认启用及重载生效', () => {
  const field = CONFIG_GROUPS.flatMap(group => group.fields).find(entry => entry.path === 'qqEnabled')
  assert.ok(field)
  assert.equal(tabForPath(field.path), 'bot')
  assert.equal(field.type, 'switch')
  assert.equal(field.reloadRequired, true)
  assert.match(field.label, /QQ/)
  assert.match(field.hint, /默认启用.*重载/)
  assert.equal(isFieldVisible(field, valueOf({ qqEnabled: false })), true)
})

check('007 企业微信配置可独立编辑，全部需重载，提示密钥明文与白名单语义', () => {
  const fields = CONFIG_GROUPS.filter(group => group.tab === 'bot').flatMap(group => group.fields)
    .filter(field => field.path.startsWith('wecom'))
  assert.deepEqual(Object.fromEntries(fields.map(field => [field.path, field.type])), {
    wecomEnabled: 'switch', wecomBotId: 'text', wecomSecret: 'secret',
    wecomAllowedGroups: 'lines', wecomRespondToC2C: 'switch',
  })
  assert.ok(fields.every(field => field.reloadRequired && isFieldVisible(field, valueOf({ qqEnabled: false }))))
  const field = path => fields.find(item => item.path === path)
  assert.match(field('wecomEnabled').hint, /默认关闭/)
  assert.match(field('wecomBotId').placeholder, /WECOM_BOT_ID/)
  assert.match(field('wecomSecret').placeholder, /WECOM_SECRET/)
  assert.match(field('wecomSecret').hint, /明文/)
  assert.match(field('wecomAllowedGroups').hint, /chatid.*留空.*不限制/)
  assert.match(field('wecomRespondToC2C').hint, /默认关闭/)
})

check('008 飞书五项配置独立可编辑并需重载，提示默认值、凭据和群白名单', () => {
  const fields = CONFIG_GROUPS.filter(group => group.tab === 'bot').flatMap(group => group.fields)
    .filter(field => field.path.startsWith('feishu'))
  assert.deepEqual(Object.fromEntries(fields.map(field => [field.path, field.type])), {
    feishuEnabled: 'switch', feishuAppId: 'text', feishuAppSecret: 'secret',
    feishuAllowedGroups: 'lines', feishuRespondToC2C: 'switch',
  })
  assert.ok(fields.every(field => field.reloadRequired && isFieldVisible(field, valueOf({ qqEnabled: false, wecomEnabled: false }))))
  const field = path => fields.find(item => item.path === path)
  assert.match(field('feishuEnabled').hint, /默认关闭/)
  assert.match(field('feishuAppId').placeholder, /FEISHU_APP_ID/)
  assert.match(field('feishuAppSecret').placeholder, /FEISHU_APP_SECRET/)
  assert.match(field('feishuAppSecret').hint, /明文/)
  assert.match(field('feishuAllowedGroups').hint, /chat_id.*留空.*不限制/)
  assert.match(field('feishuRespondToC2C').hint, /默认关闭/)
})

check('每个字段只属于一个 tab，三块分别有 15 / 7 / 12 个字段', () => {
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
  assert.deepEqual(counts, { bot: 15, issues: 7, autofix: 12 })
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
    bot: { dirty: 2, invalid: false },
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
