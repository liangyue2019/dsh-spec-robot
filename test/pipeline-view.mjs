/**
 * 面板流水线按钮/标签纯逻辑的离线测试。
 * 运行：node test/pipeline-view.mjs
 *
 * Node 22 直接按类型剥除 import 纯 TS 模块（同 test/settings-model.mjs），不需要编译。
 */
import assert from 'node:assert/strict'
import {
  briefFeatures,
  briefIsCurrent,
  criterionStatusLabel,
  panelActions,
  pipelineStatusLabel,
  sddChangesForDisplay,
  verificationIsCurrent,
  verificationVerdictLabel,
} from '../src/client/pipelineView.ts'

const checks = []
function check(name, fn) { checks.push([name, fn]) }

const SPEC = {
  schemaVersion: 1,
  analysisId: 'analysis-1',
  repo: 'git@example.com:o/r.git',
  baseRef: 'v1',
  baseSha: 'base-1',
  createdAt: 1,
  desiredBehavior: '行为',
  acceptanceCriteria: [{ id: 'AC-1', text: '验收', verifyBy: 'automated' }],
  nonGoals: [],
  assumptions: [],
  openQuestions: [],
}
const PLAN = {
  schemaVersion: 1,
  analysisId: 'analysis-1',
  createdAt: 1,
  rootCause: '根因',
  codeEvidence: [{ file: 'src/a.ts', line: 1 }],
  changeScope: ['src/a.ts'],
  verificationPlan: [{ acId: 'AC-1', how: '测试' }],
  risks: [],
}
const VERIFIED = {
  schemaVersion: 1,
  analysisId: 'analysis-1',
  fixCommit: 'commit-1',
  sessionId: 'verify-1',
  verdict: 'verified',
  criteria: [{ id: 'AC-1', status: 'pass', evidence: 'ok' }],
  testRun: {
    configured: true,
    ran: true,
    command: 'pnpm test',
    status: 'passed',
    exitCode: 0,
    signal: null,
    timedOut: false,
    durationMs: 1,
    outputSummary: 'ok',
    outputTruncated: false,
    commit: 'commit-1',
  },
  startedAt: 1,
  finishedAt: 2,
}

const BRIEF = {
  schemaVersion: 1,
  analysisId: 'analysis-1',
  analysis: '分析结果',
  direction: '修复方向',
  featurePaths: [{ path: 'specs/001-existing', action: 'modify' }],
  candidates: [],
  recordedAt: 1,
}
const SDD = {
  schemaVersion: 1,
  analysisId: 'analysis-1',
  mode: 'auto',
  enabled: true,
  hasSpecify: true,
  baseSha: 'base-1',
  detectedAt: 1,
}

/** 基准 pipeline（verified 且证据当前）。 */
function pipeline(overrides = {}) {
  return {
    status: 'verified',
    analysisId: 'analysis-1',
    spec: SPEC,
    plan: PLAN,
    verification: VERIFIED,
    fixBranch: 'fix/issue-1',
    fixCommit: 'commit-1',
    worktree: '/tmp/worktree',
    brief: BRIEF,
    sdd: SDD,
    ...overrides,
  }
}

const ALL_FALSE = { analyze: false, fix: false, publish: false, confirmPartial: false }

check('pipelineStatusLabel 覆盖旧状态与四个新状态，绝不返回 undefined', () => {
  const statuses = [
    'preparing', 'analyzing', 'analyzed', 'failed', 'fixing', 'fixed', 'fix_failed',
    'verifying', 'verified', 'verify_partial', 'verify_failed', 'pr_ready',
  ]
  for (const status of statuses) {
    const label = pipelineStatusLabel(status)
    assert.equal(typeof label, 'string')
    assert.ok(label.length > 0)
    assert.notEqual(label, 'undefined')
  }
  assert.equal(pipelineStatusLabel('verifying'), '验证中')
  assert.equal(pipelineStatusLabel('verified'), '已验证')
  assert.equal(pipelineStatusLabel('verify_partial'), '部分验证')
  assert.equal(pipelineStatusLabel('verify_failed'), '验证失败')
  assert.equal(pipelineStatusLabel('unknown-status'), 'unknown-status')
  assert.equal(typeof pipelineStatusLabel(undefined), 'string')
  assert.equal(typeof pipelineStatusLabel(null), 'string')
})

check('verificationVerdictLabel / criterionStatusLabel 映射完整', () => {
  assert.equal(verificationVerdictLabel('verified'), '已验证')
  assert.equal(verificationVerdictLabel('partial'), '部分验证')
  assert.equal(verificationVerdictLabel('failed'), '验证失败')
  for (const value of ['verified', 'partial', 'failed', 'weird']) {
    assert.notEqual(verificationVerdictLabel(value), 'undefined')
  }
  assert.equal(typeof verificationVerdictLabel(undefined), 'string')
  assert.equal(criterionStatusLabel('pass'), '通过')
  assert.equal(criterionStatusLabel('fail'), '失败')
  assert.equal(criterionStatusLabel('unverified'), '未验证')
  assert.equal(typeof criterionStatusLabel(undefined), 'string')
})

check('无 pipeline：autofixReady 决定分析按钮；未就绪全部禁用', () => {
  assert.deepEqual(panelActions(undefined, true), { analyze: true, fix: false, publish: false, confirmPartial: false })
  assert.deepEqual(panelActions(null, true), { analyze: true, fix: false, publish: false, confirmPartial: false })
  assert.deepEqual(panelActions(undefined, false), ALL_FALSE)
})

check('autofixReady=false 时任何状态都全部禁用', () => {
  for (const status of ['analyzed', 'fix_failed', 'verify_failed', 'verified', 'verify_partial', 'fixed', 'failed']) {
    assert.deepEqual(panelActions(pipeline({ status }), false), ALL_FALSE, `${status} 应全部禁用`)
  }
})

check('preparing / analyzing / fixing / verifying：四个动作全 false', () => {
  for (const status of ['preparing', 'analyzing', 'fixing', 'verifying']) {
    assert.deepEqual(panelActions(pipeline({ status }), true), ALL_FALSE, `${status} 应全部禁用`)
  }
})

check('analyzed：有当前 spec+plan 可分析+修复；旧记录只可重新分析', () => {
  assert.deepEqual(panelActions(pipeline({ status: 'analyzed' }), true), {
    analyze: true, fix: true, publish: false, confirmPartial: false,
  })
  assert.deepEqual(panelActions(pipeline({ status: 'analyzed', spec: undefined, plan: undefined }), true), {
    analyze: true, fix: false, publish: false, confirmPartial: false,
  })
  assert.deepEqual(panelActions(pipeline({
    status: 'analyzed',
    spec: { ...SPEC, acceptanceCriteria: [] },
  }), true).fix, false, '没有 AC 不可修复')
  assert.deepEqual(panelActions(pipeline({
    status: 'analyzed',
    spec: { ...SPEC, analysisId: 'stale' },
  }), true).fix, false, '旧代次 spec 不可修复')
  assert.deepEqual(panelActions(pipeline({
    status: 'analyzed',
    plan: { ...PLAN, analysisId: 'stale' },
  }), true).fix, false, '旧代次 plan 不可修复')
})

check('fix_failed：有 spec/plan 可重分析+重修复；旧记录只可重分析', () => {
  assert.deepEqual(panelActions(pipeline({ status: 'fix_failed' }), true), {
    analyze: true, fix: true, publish: false, confirmPartial: false,
  })
  assert.deepEqual(panelActions(pipeline({ status: 'fix_failed', spec: undefined, plan: undefined }), true), {
    analyze: true, fix: false, publish: false, confirmPartial: false,
  })
})

check('verify_failed：可重新分析/重新修复，不可发布', () => {
  assert.deepEqual(panelActions(pipeline({ status: 'verify_failed' }), true), {
    analyze: true, fix: true, publish: false, confirmPartial: false,
  })
  assert.deepEqual(panelActions(pipeline({ status: 'verify_failed', spec: undefined, plan: undefined }), true), {
    analyze: true, fix: false, publish: false, confirmPartial: false,
  })
})

check('verified（verification 当前）：只显示发布；过期/缺失不显示发布', () => {
  assert.deepEqual(panelActions(pipeline(), true), {
    analyze: false, fix: false, publish: true, confirmPartial: false,
  })
  const stale = panelActions(pipeline({
    verification: { ...VERIFIED, analysisId: 'old-analysis' },
  }), true)
  assert.equal(stale.publish, false)
  assert.equal(stale.confirmPartial, false)
  const staleCommit = panelActions(pipeline({
    verification: { ...VERIFIED, fixCommit: 'old-commit' },
  }), true)
  assert.equal(staleCommit.publish, false)
  const missing = panelActions(pipeline({ verification: undefined }), true)
  assert.equal(missing.publish, false)
  const noBranch = panelActions(pipeline({ fixBranch: undefined }), true)
  assert.equal(noBranch.publish, false)
  const noCommit = panelActions(pipeline({ fixCommit: undefined }), true)
  assert.equal(noCommit.publish, false)
})

check('verify_partial（verification 当前）：publish 与 confirmPartial 可用，无 analyze/fix', () => {
  const partialVerification = { ...VERIFIED, verdict: 'partial' }
  const actions = panelActions(pipeline({ status: 'verify_partial', verification: partialVerification }), true)
  assert.deepEqual(actions, { analyze: false, fix: false, publish: true, confirmPartial: true })
  const stale = panelActions(pipeline({
    status: 'verify_partial',
    verification: { ...partialVerification, fixCommit: 'old' },
  }), true)
  assert.equal(stale.publish, false)
  assert.equal(stale.confirmPartial, false)
  const missing = panelActions(pipeline({ status: 'verify_partial', verification: undefined }), true)
  assert.equal(missing.confirmPartial, false)
})

check('旧 fixed：不可发布；有 spec/plan 且无当前验证可重新修复，否则只可分析', () => {
  assert.deepEqual(panelActions(pipeline({ status: 'fixed', verification: undefined }), true), {
    analyze: true, fix: true, publish: false, confirmPartial: false,
  })
  assert.deepEqual(panelActions(pipeline({
    status: 'fixed', verification: undefined, spec: undefined, plan: undefined,
  }), true), {
    analyze: true, fix: false, publish: false, confirmPartial: false,
  })
  const withCurrentVerification = panelActions(pipeline({ status: 'fixed' }), true)
  assert.equal(withCurrentVerification.publish, false, '旧 fixed 即使带 verification 也不可发布（评审决议 3）')
  assert.equal(withCurrentVerification.confirmPartial, false)
  assert.equal(withCurrentVerification.fix, false)
})

check('pr_ready：只展示既有链接，四个动作全 false', () => {
  assert.deepEqual(panelActions(pipeline({
    status: 'pr_ready', prUrl: 'https://github.com/o/r/pull/1', prNumber: 1,
  }), true), ALL_FALSE)
})

check('failed：只允许重新分析', () => {
  assert.deepEqual(panelActions(pipeline({ status: 'failed' }), true), {
    analyze: true, fix: false, publish: false, confirmPartial: false,
  })
})

check('已发布标志（prUrl / prNumber / publishedAt）阻止重新分析', () => {
  for (const flag of [{ prUrl: 'https://x' }, { prNumber: 3 }, { publishedAt: 123 }]) {
    const actions = panelActions(pipeline({ status: 'analyzed', ...flag }), true)
    assert.equal(actions.analyze, false, `${JSON.stringify(flag)} 不应允许重新分析`)
  }
})

check('缺少新字段的旧 pipeline 调用 panelActions 不抛错', () => {
  const legacy = { status: 'analyzed', summary: '旧摘要', worktree: '/x', files: ['a'], steps: ['b'] }
  assert.doesNotThrow(() => panelActions(legacy, true))
  assert.equal(panelActions(legacy, true).fix, false)
})

check('briefIsCurrent：合法 002 brief 通过；缺字段/代次/形状不合法返回 false', () => {
  const current = pipeline({ status: 'analyzed' })
  assert.equal(briefIsCurrent(current), true)
  assert.equal(briefIsCurrent(undefined), false)
  assert.equal(briefIsCurrent(null), false)
  assert.equal(briefIsCurrent({ status: 'analyzed' }), false)
  assert.equal(briefIsCurrent({ ...current, brief: undefined }), false)
  assert.equal(briefIsCurrent({ ...current, sdd: undefined }), false)
  assert.equal(briefIsCurrent({ ...current, brief: { ...BRIEF, analysisId: 'old' } }), false)
  assert.equal(briefIsCurrent({ ...current, sdd: { ...SDD, analysisId: 'old' } }), false)
  assert.equal(briefIsCurrent({ ...current, brief: { ...BRIEF, analysis: '   ' } }), false)
  assert.equal(briefIsCurrent({ ...current, brief: { ...BRIEF, direction: '' } }), false)
  assert.equal(briefIsCurrent({ ...current, brief: { ...BRIEF, featurePaths: [{ path: 'specs/01-x', action: 'modify' }] } }), false)
  assert.equal(briefIsCurrent({ ...current, brief: { ...BRIEF, featurePaths: [{ path: 'specs/001-x', action: 'delete' }] } }), false)
  assert.equal(briefIsCurrent({ ...current, brief: { ...BRIEF, featurePaths: [] } }), false, 'SDD 启用时不能为空')
  assert.equal(briefIsCurrent({
    ...current,
    sdd: { ...SDD, enabled: false },
    brief: { ...BRIEF, featurePaths: [] },
  }), true, 'SDD 关闭且 featurePaths 为空合法')
  assert.equal(briefIsCurrent({
    ...current,
    sdd: { ...SDD, enabled: false },
  }), false, 'SDD 关闭时 featurePaths 必须为空')
  assert.equal(briefIsCurrent({ ...current, brief: { ...BRIEF, featurePaths: undefined } }), false)
  assert.equal(briefIsCurrent({ ...current, brief: { ...BRIEF, featurePaths: [BRIEF.featurePaths[0], BRIEF.featurePaths[0]] } }), false)
})

check('panelActions：无 brief 的旧 analyzed/fix_failed/verify_failed/fixed 不提供修复但可重新分析', () => {
  for (const status of ['analyzed', 'fix_failed', 'verify_failed']) {
    const actions = panelActions(pipeline({ status, brief: undefined, sdd: undefined }), true)
    assert.equal(actions.fix, false, `${status} 旧记录不应显示修复`)
    assert.equal(actions.analyze, true, `${status} 仍可重新分析`)
  }
  const legacyFixed = panelActions(pipeline({ status: 'fixed', verification: undefined, brief: undefined, sdd: undefined }), true)
  assert.equal(legacyFixed.fix, false)
  assert.equal(legacyFixed.analyze, true)
  // verify_partial 的确认发布不因无 brief 被改动。
  const partial = panelActions(pipeline({
    status: 'verify_partial',
    verification: { ...VERIFIED, verdict: 'partial' },
    brief: undefined,
    sdd: undefined,
  }), true)
  assert.equal(partial.confirmPartial, true)
  assert.equal(partial.publish, true)
  // autofixReady=false 仍全部 false（即使 brief 合法）。
  assert.deepEqual(panelActions(pipeline({ status: 'analyzed' }), false), ALL_FALSE)
})

check('briefFeatures：动作标签、候选仅展示；旧字段缺失安全返回空', () => {
  const display = briefFeatures(pipeline({
    brief: {
      ...BRIEF,
      featurePaths: [
        { path: 'specs/001-existing', action: 'modify' },
        { path: 'specs/003-new', action: 'create' },
      ],
      candidates: ['specs/004-maybe'],
    },
  }))
  assert.equal(display.analysis, '分析结果')
  assert.equal(display.direction, '修复方向')
  assert.deepEqual(display.features.map((item) => item.label), ['修改', '新建'])
  assert.deepEqual(display.features.map((item) => item.path), ['specs/001-existing', 'specs/003-new'])
  assert.deepEqual(display.candidates, ['specs/004-maybe'])
  assert.equal(display.features.some((item) => item.path === 'specs/004-maybe'), false, '候选不能进入写入目标')
  assert.deepEqual(briefFeatures(undefined), { analysis: '', direction: '', features: [], candidates: [] })
  assert.deepEqual(briefFeatures({ status: 'analyzed' }), { analysis: '', direction: '', features: [], candidates: [] })
  assert.doesNotThrow(() => briefFeatures({ brief: { analysis: 1, featurePaths: 'x' } }))
})

check('sddChangesForDisplay：仅当前 analysisId+fixCommit 的 features 展示，stale/旧记录为空', () => {
  const changes = {
    schemaVersion: 1,
    analysisId: 'analysis-1',
    fixCommit: 'commit-1',
    features: [
      { path: 'specs/001-existing', action: 'modify', files: ['specs/001-existing/spec.md', 'specs/001-existing/plan.md', 'specs/001-existing/tasks.md'], created: [] },
      { path: 'specs/003-new', action: 'create', files: ['specs/003-new/spec.md'], created: ['specs/003-new/spec.md'] },
    ],
    recordedAt: 1,
  }
  const display = sddChangesForDisplay(pipeline({ sddChanges: changes }))
  assert.deepEqual(display.map((item) => item.label), ['修改', '新建'])
  assert.deepEqual(display[0].files, changes.features[0].files)
  assert.deepEqual(display[1].created, changes.features[1].created)
  assert.deepEqual(sddChangesForDisplay(pipeline({ sddChanges: { ...changes, analysisId: 'old' } })), [])
  assert.deepEqual(sddChangesForDisplay(pipeline({ sddChanges: { ...changes, fixCommit: 'old' } })), [])
  assert.deepEqual(sddChangesForDisplay(pipeline({ sddChanges: { ...changes, features: [] } })), [])
  assert.deepEqual(sddChangesForDisplay(pipeline({ sddChanges: undefined })), [])
  assert.deepEqual(sddChangesForDisplay(undefined), [])
  assert.doesNotThrow(() => sddChangesForDisplay({ status: 'verified', analysisId: 'analysis-1', fixCommit: 'commit-1' }))
})

check('verificationIsCurrent：analysisId / fixCommit / verdict 全匹配才算当前', () => {
  assert.equal(verificationIsCurrent(pipeline()), true)
  assert.equal(verificationIsCurrent(pipeline({ analysisId: 'other' })), false)
  assert.equal(verificationIsCurrent(pipeline({ fixCommit: 'other' })), false)
  assert.equal(verificationIsCurrent(pipeline({ verification: { ...VERIFIED, verdict: 'weird' } })), false)
  assert.equal(verificationIsCurrent(pipeline({ verification: undefined })), false)
  assert.equal(verificationIsCurrent(pipeline({ analysisId: undefined })), false)
  assert.equal(verificationIsCurrent(pipeline({ fixCommit: undefined })), false)
  assert.equal(verificationIsCurrent(undefined), false)
  assert.equal(verificationIsCurrent(null), false)
  assert.equal(verificationIsCurrent({ status: 'verified' }), false)
})

let failed = 0
for (const [name, fn] of checks) {
  try {
    await fn()
    console.log(`PASS  ${name}`)
  } catch (error) {
    failed += 1
    console.log(`FAIL  ${name}\n      ${error instanceof Error ? error.stack ?? error.message : String(error)}`)
  }
}
console.log(`\n${checks.length - failed}/${checks.length} passed`)
process.exit(failed === 0 ? 0 : 1)
