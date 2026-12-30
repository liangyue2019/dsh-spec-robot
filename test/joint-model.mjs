import assert from 'node:assert/strict'
import test from 'node:test'
import { integrationIsCurrent, leadPrompt, validateBatches, validateJointReport } from '../jointModel.js'

const ids = ['web', 'api', 'default']
test('025 联调回执不可复用旧轮、替代必要单仓测试或缺少任一仓证据', () => {
  const runId = 'current'
  const projects = ids.map(projectId => ({ projectId, analysisId: projectId, commit: projectId, evidence: '有效' }))
  const integration = { status: 'passed', projects, evidence: '全员', runId }
  const tasks = ids.map(projectId => ({ projectId, pipeline: { jointRunId: runId, analysisId: projectId, fixCommit: projectId,
    projectConfig: {}, verification: { testRun: { source: 'joint', runId, commit: projectId, status: 'passed', ran: true } } } }))
  const check = patch => integrationIsCurrent({ joint: { runId, requiresIntegration: true, integration: { ...integration, ...patch } }, tasks })
  assert.equal(check(), true)
  for (const patch of [{runId:'old'}, {status:'missing'}, {projects:projects.slice(1)}, {projects:[projects[0],projects[0],projects[2]]}]) assert.equal(check(patch), false)
  const p = tasks[1].pipeline
  p.verification.testRun.runId = 'old'
  assert.equal(check(), false)
  p.verification.testRun.runId = runId
  p.projectConfig.testCommand = 'required'
  assert.equal(check(), false)
  assert.equal(integrationIsCurrent({joint:{runId,phase:'verify'},tasks:[]}), false)
})
const projects = ids.map(id => ({ id, name: `项目-${id}`, autoFix: { repoUrl: '不应输出地址' } }))
const issue = {
  id: 12, title: '统一登录', summary: '新增登录入口', sourceText: '登录问题', reporter: '不应输出账号',
  joint: { runId: 'session-123', phase: 'analysis', clarification: '使用已有绑定' },
  tasks: ids.map(projectId => ({ projectId, assignment: `负责-${projectId}`, pipeline: {
    spec: { desiredBehavior: '使用新接口', assumptions: ['有条件开放'] },
    plan: { changeScope: ['src/app.js'] }, fixCommit: 'abc1234',
    projectConfig: { testCommand: '不应输出测试命令' }, verification: { testRun: { outputSummary: '不应输出原始日志' } },
  } })),
}

test('019 支持串行、并行、混合；已校验批次不受输入修改影响', () => {
  for (const batches of [[ids.slice()], [['api'], ['web'], ['default']], [['default', 'web'], ['api']]]) {
    const result = validateBatches(batches, ids)
    assert.deepEqual(result, batches)
    batches[0].pop()
    assert.notDeepEqual(result, batches)
  }
})

test('019 拒绝空批次、缺项、重复、外部分工、类型混用，不回显输入', () => {
  for (const invalid of [null, [], [ids, []], [ids, ['web']], [['web', 'api']], [['web', 'api', '禁止回显']],
    [['web', 'api', false]], [ids.slice(0, 2), 'default'], [[...ids, null]], new Array(2)]) {
    assert.throws(() => validateBatches(invalid, ids), e => /项目|批次/.test(e.message) && !e.message.includes('禁止回显'))
  }
  assert.throws(() => validateBatches([['web']], ['web', 'web']))
})

test('019 各阶段报告只保留授权字段，不接受缺失或伪造通过', () => {
  const all = { summary: ' 摘要 ', contract: ' 契约 ', questions: [' 问题 '], passed: true, status: 'done', runId: '错代次' }
  assert.deepEqual(validateJointReport(all, 'analysis'), { summary: '摘要', contract: '契约', questions: ['问题'] })
  assert.deepEqual(validateJointReport(all, 'fix'), { summary: '摘要' })
  assert.deepEqual(validateJointReport({ ...all, passed: false }, 'verify'), { summary: '摘要', passed: false })
  for (const passed of [undefined, 1, 'true', null]) assert.throws(() => validateJointReport({ ...all, passed }, 'verify'))
  for (const bad of [null, [], { summary: 'x' }, { ...all, contract: ' ' }, { ...all, summary: '\0' },
    { ...all, questions: [''] }, { ...all, questions: new Array(1) }, { ...all, questions: Array(21).fill('x') },
    { ...all, questions: ['a'.repeat(501)] }, { ...all, contract: 'a'.repeat(4001) }]) {
    assert.throws(() => validateJointReport(bad, 'analysis'))
  }
  assert.throws(() => validateJointReport(all, 'publish'))
})

test('019 协调提示限定身份与调度协议，只提供必要资料，区分静态检查和真实联调', () => {
  for (const phase of ['analysis', 'fix', 'verify']) {
    const joint = phase === 'analysis' ? issue.joint : { ...issue.joint, phase, summary: '统一方案', contract: '约定路径', answer: '用户决定' }
    const prompt = leadPrompt({ ...issue, joint }, projects)
    for (const text of ['session-123', '12', 'spec_robot_joint', 'dispatch', 'report', '只读', '不可信', '使用已有绑定']) assert.ok(prompt.includes(text), text)
    for (const id of ids) assert.ok(prompt.includes(`负责-${id}`))
    assert.doesNotMatch(prompt, /不应输出/)
    if (phase === 'analysis') assert.match(prompt, /questions/)
    else for (const text of ['约定路径', '统一方案', '用户决定']) assert.ok(prompt.includes(text), text)
    if (phase === 'fix') assert.match(prompt, /batches/)
    if (phase === 'verify') assert.match(prompt, /passed=false/)
  }
  assert.throws(() => leadPrompt({ ...issue, joint: { phase: 'other' } }, projects))
})
