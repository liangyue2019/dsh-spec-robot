/**
 * 修复流水线的纯逻辑离线测试（不联网、不访问真实 QQ/LLM/GitHub）。
 * 运行：node test/pipeline-model.mjs
 *
 * 覆盖 quickstart A1、A2、A5、A6、A7、A9–A12、A14、A16、A17 与 testCommand 的
 * 退出码/信号/超时/输出截断/spawn error，以及 SC-006 要求的纯函数口径。
 */
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import {
  buildPullRequestBody,
  canStartAnalysis,
  canStartFix,
  classifySddChangeSet,
  computeVerdict,
  diffDeviations,
  forbiddenFixPaths,
  isAppendOnlyTasks,
  isAllowedSddDoc,
  missingRequiredSddDocs,
  publishGate,
  sddHistoryViolations,
  validateBrief,
  validateStoredBrief,
  validateFeaturePath,
  validateFixReportDraft,
  validatePlan,
  validateSpec,
  validateVerificationReport,
  verificationIsCurrent,
} from '../pipelineModel.js'
import {
  DEFAULT_TEST_OUTPUT_BYTES,
  DEFAULT_TEST_TIMEOUT_MS,
  runTestCommand,
} from '../testCommand.js'

const checks = []
function check(name, fn) { checks.push([name, fn]) }
const errorsOf = (result) => (result.errors ?? []).join('；')

/** 一份合法的 spec raw（可被单用例覆盖若干字段）。 */
function specRaw(overrides = {}) {
  return {
    desiredBehavior: '  刷新页面后保留上次选择的时间范围。  ',
    acceptanceCriteria: [
      { id: 'AC-1', text: '  重新打开时保留上次范围。 ', verifyBy: 'automated' },
      { id: 'AC-2', text: ' 首次打开使用默认范围。 ', verifyBy: 'automated' },
    ],
    nonGoals: [' 不改后端 API '],
    assumptions: [' localStorage 可用 '],
    openQuestions: [' 是否需要跨设备同步？ '],
    // 模型多传的字段应被忽略。
    analysisId: 'forged',
    repo: 'forged-repo',
    ...overrides,
  }
}

/** 合法 spec 的校验结果 value。 */
function validSpecValue() {
  const result = validateSpec(specRaw())
  assert.equal(result.ok, true, `fixture spec 应合法：${errorsOf(result)}`)
  return result.value
}

/** 合法 plan raw。 */
function planRaw(overrides = {}) {
  return {
    rootCause: '  timeRange 只存在组件内存。 ',
    codeEvidence: [{ file: ' src/client/Dashboard.tsx ', line: 42, note: ' useState 写死默认值 ', extra: 'ignored' }],
    changeScope: ['src/client/Dashboard.tsx', './src/client\\', 'docs/*.md', 'lib/**'],
    verificationPlan: [
      { acId: 'AC-1', how: ' 运行持久化用例 ' },
      { acId: 'AC-2', how: ' 运行默认值用例 ' },
    ],
    risks: [' localStorage 不可用时回退默认值 '],
    ...overrides,
  }
}

/** 合法 plan 的 value。 */
function validPlanValue(spec = validSpecValue()) {
  const result = validatePlan(planRaw(), spec)
  assert.equal(result.ok, true, `fixture plan 应合法：${errorsOf(result)}`)
  return result.value
}

/** 合法 fixReportDraft raw。 */
function fixReportRaw(overrides = {}) {
  return {
    implementations: [
      { acId: 'AC-1', implementation: ' 从 localStorage 读取并写回。 ', evidence: 'Dashboard.tsx:42' },
      { acId: 'AC-2', implementation: ' 没有缓存值时使用默认范围。 ' },
    ],
    ...overrides,
  }
}

const PASSED_TEST_RUN = {
  configured: true,
  ran: true,
  command: 'pnpm test',
  status: 'passed',
  exitCode: 0,
  signal: null,
  timedOut: false,
  durationMs: 10,
  outputSummary: 'ok',
  outputTruncated: false,
  commit: 'commit-1',
}

const NOT_CONFIGURED_TEST_RUN = {
  configured: false,
  ran: false,
  command: '',
  status: 'not_configured',
  exitCode: null,
  signal: null,
  timedOut: false,
  durationMs: 0,
  outputSummary: '',
  outputTruncated: false,
  commit: 'commit-1',
  note: '未运行测试命令',
}

const PASS_CRITERIA = [
  { id: 'AC-1', status: 'pass', evidence: 'Dashboard.tsx:42 读取 localStorage；pnpm test 通过' },
  { id: 'AC-2', status: 'pass', evidence: 'Dashboard.tsx:46 默认值路径；pnpm test 通过' },
]

/** 一条处于 verified 状态、证据自洽的 pipeline。 */
function verifiedPipeline(overrides = {}) {
  const spec = { ...validSpecValue(), analysisId: 'analysis-1', repo: 'git@example.com:o/r.git', baseRef: 'v1', baseSha: 'base-1', createdAt: 1 }
  return {
    status: 'verified',
    analysisId: 'analysis-1',
    fixCommit: 'commit-1',
    fixBranch: 'fix/issue-1',
    fixFiles: ['src/client/Dashboard.tsx'],
    baseSha: 'base-1',
    spec,
    plan: { ...validPlanValue(spec), analysisId: 'analysis-1', createdAt: 1 },
    verification: {
      schemaVersion: 1,
      analysisId: 'analysis-1',
      fixCommit: 'commit-1',
      sessionId: 'verify-1',
      verdict: 'verified',
      criteria: PASS_CRITERIA,
      testRun: PASSED_TEST_RUN,
      startedAt: 1,
      finishedAt: 2,
      workspaceUnchanged: true,
    },
    ...overrides,
  }
}

/** 一条 partial（未配置测试命令）的 pipeline。 */
function partialPipeline(overrides = {}) {
  const base = verifiedPipeline()
  base.status = 'verify_partial'
  base.verification = {
    ...base.verification,
    verdict: 'partial',
    testRun: NOT_CONFIGURED_TEST_RUN,
  }
  return { ...base, ...overrides }
}

// ── validateSpec / validatePlan ───────────────────────────────────

check('A1 validateSpec 合法输入通过并规范化', () => {
  const result = validateSpec(specRaw())
  assert.equal(result.ok, true, errorsOf(result))
  assert.deepEqual(result.errors, [])
  assert.equal(result.value.schemaVersion, 1)
  assert.equal(result.value.desiredBehavior, '刷新页面后保留上次选择的时间范围。')
  assert.deepEqual(result.value.acceptanceCriteria[0], {
    id: 'AC-1',
    text: '重新打开时保留上次范围。',
    verifyBy: 'automated',
  })
  assert.deepEqual(result.value.nonGoals, ['不改后端 API'])
  assert.deepEqual(result.value.assumptions, ['localStorage 可用'])
  assert.deepEqual(result.value.openQuestions, ['是否需要跨设备同步？'])
  assert.equal(result.value.analysisId, undefined, '模型传入的 analysisId 不应进入 value')
  assert.equal(result.value.repo, undefined)
})

check('A1 validateSpec 缺省可选数组得到空数组，未知字段被忽略', () => {
  const result = validateSpec({
    desiredBehavior: 'x',
    acceptanceCriteria: [{ id: 'AC-1', text: 't', verifyBy: 'manual' }],
    unknownField: 123,
  })
  assert.equal(result.ok, true, errorsOf(result))
  assert.deepEqual(result.value.nonGoals, [])
  assert.deepEqual(result.value.assumptions, [])
  assert.deepEqual(result.value.openQuestions, [])
  assert.equal(result.value.acceptanceCriteria[0].verifyBy, 'manual')
})

check('A2 validateSpec 拒绝空 desiredBehavior 与空 AC', () => {
  const noBehavior = validateSpec(specRaw({ desiredBehavior: '   ' }))
  assert.equal(noBehavior.ok, false)
  assert.match(errorsOf(noBehavior), /desiredBehavior/)

  const noCriteria = validateSpec(specRaw({ acceptanceCriteria: [] }))
  assert.equal(noCriteria.ok, false)
  assert.match(errorsOf(noCriteria), /acceptanceCriteria/)

  const notArray = validateSpec(specRaw({ acceptanceCriteria: 'AC-1' }))
  assert.equal(notArray.ok, false)
  assert.match(errorsOf(notArray), /acceptanceCriteria/)
})

check('A2 validateSpec 拒绝重复 AC id、非法 verifyBy 与非法 id 格式', () => {
  const duplicate = validateSpec(specRaw({
    acceptanceCriteria: [
      { id: 'AC-1', text: 'a', verifyBy: 'automated' },
      { id: 'AC-1', text: 'b', verifyBy: 'automated' },
    ],
  }))
  assert.equal(duplicate.ok, false)
  assert.match(errorsOf(duplicate), /重复/)

  for (const verifyBy of ['auto', '', 'AUTOMATED', 'human']) {
    const result = validateSpec(specRaw({
      acceptanceCriteria: [{ id: 'AC-1', text: 'a', verifyBy }],
    }))
    assert.equal(result.ok, false, `verifyBy=${verifyBy} 应被拒绝`)
    assert.match(errorsOf(result), /verifyBy/)
  }

  for (const id of ['AC-0', 'AC-01', 'A-1', 'AC-1000', '']) {
    const result = validateSpec(specRaw({
      acceptanceCriteria: [{ id, text: 'a', verifyBy: 'automated' }],
    }))
    assert.equal(result.ok, false, `id=${JSON.stringify(id)} 应被拒绝`)
    assert.match(errorsOf(result), /id/)
  }
})

check('A2 validateSpec 的长度/数量边界：超限报错而不是静默裁剪', () => {
  const okLong = validateSpec(specRaw({ desiredBehavior: 'x'.repeat(4000) }))
  assert.equal(okLong.ok, true, '4000 字符应允许')
  const tooLong = validateSpec(specRaw({ desiredBehavior: 'x'.repeat(4001) }))
  assert.equal(tooLong.ok, false)
  assert.match(errorsOf(tooLong), /desiredBehavior.*4000/)

  const tooMany = validateSpec(specRaw({
    acceptanceCriteria: Array.from({ length: 31 }, (_, i) => ({ id: `AC-${i + 1}`, text: 't', verifyBy: 'automated' })),
  }))
  assert.equal(tooMany.ok, false)
  assert.match(errorsOf(tooMany), /最多 30/)

  const longText = validateSpec(specRaw({
    acceptanceCriteria: [{ id: 'AC-1', text: 'x'.repeat(1001), verifyBy: 'automated' }],
  }))
  assert.equal(longText.ok, false)
  assert.match(errorsOf(longText), /1000/)

  const longList = validateSpec(specRaw({ nonGoals: ['x'.repeat(501)] }))
  assert.equal(longList.ok, false)
  assert.match(errorsOf(longList), /nonGoals/)

  const tooManyQuestions = validateSpec(specRaw({ openQuestions: Array.from({ length: 21 }, () => 'q') }))
  assert.equal(tooManyQuestions.ok, false)
  assert.match(errorsOf(tooManyQuestions), /openQuestions/)
})

check('A1 validatePlan 合法输入通过并规范化路径', () => {
  const spec = validSpecValue()
  const result = validatePlan(planRaw(), spec)
  assert.equal(result.ok, true, errorsOf(result))
  assert.equal(result.value.schemaVersion, 1)
  assert.equal(result.value.rootCause, 'timeRange 只存在组件内存。')
  assert.deepEqual(result.value.codeEvidence, [{
    file: 'src/client/Dashboard.tsx',
    line: 42,
    note: ' useState 写死默认值 '.trim(),
  }])
  assert.deepEqual(result.value.changeScope, [
    'src/client/Dashboard.tsx',
    'src/client/',
    'docs/*.md',
    'lib/**',
  ])
  assert.deepEqual(result.value.verificationPlan[0], { acId: 'AC-1', how: '运行持久化用例' })
  assert.deepEqual(result.value.risks, ['localStorage 不可用时回退默认值'])
})

check('A2 validatePlan 拒绝空根因、空代码依据、空改动范围', () => {
  const spec = validSpecValue()
  const bad = [
    [{ rootCause: ' ' }, /rootCause/],
    [{ codeEvidence: [] }, /codeEvidence/],
    [{ codeEvidence: 'src/a.ts' }, /codeEvidence/],
    [{ codeEvidence: [{ file: ' ' }] }, /codeEvidence.*file|file.*不能为空|file/],
    [{ changeScope: [] }, /changeScope/],
    [{ changeScope: ['src/'] }, null],
  ]
  for (const [override, pattern] of bad) {
    const result = validatePlan(planRaw(override), spec)
    if (pattern === null) {
      assert.equal(result.ok, true, '只有目录前缀的 changeScope 应合法')
    } else {
      assert.equal(result.ok, false, `${JSON.stringify(override)} 应被拒绝`)
      assert.match(errorsOf(result), pattern)
    }
  }
})

check('A2 validatePlan verificationPlan 必须覆盖每条 AC 且不引用未知 AC', () => {
  const spec = validSpecValue()
  const missing = validatePlan(planRaw({
    verificationPlan: [{ acId: 'AC-1', how: 'how' }],
  }), spec)
  assert.equal(missing.ok, false)
  assert.match(errorsOf(missing), /AC-2/)

  const unknown = validatePlan(planRaw({
    verificationPlan: [
      { acId: 'AC-1', how: 'how' },
      { acId: 'AC-2', how: 'how' },
      { acId: 'AC-9', how: 'how' },
    ],
  }), spec)
  assert.equal(unknown.ok, false)
  assert.match(errorsOf(unknown), /AC-9/)

  const emptyHow = validatePlan(planRaw({
    verificationPlan: [
      { acId: 'AC-1', how: ' ' },
      { acId: 'AC-2', how: 'how' },
    ],
  }), spec)
  assert.equal(emptyHow.ok, false)
  assert.match(errorsOf(emptyHow), /how/)
})

check('A2 validatePlan 拒绝 changeScope 中的 .. / 绝对路径 / 超长项与非法 line', () => {
  const spec = validSpecValue()
  for (const scope of ['../secret', 'src/../x.ts', '/etc/passwd', 'C:\\Windows\\x', 'C:/Windows/x']) {
    const result = validatePlan(planRaw({ changeScope: [scope] }), spec)
    assert.equal(result.ok, false, `changeScope=${scope} 应被拒绝`)
    assert.match(errorsOf(result), /changeScope/)
  }
  const long = validatePlan(planRaw({ changeScope: ['x'.repeat(301)] }), spec)
  assert.equal(long.ok, false)
  assert.match(errorsOf(long), /300/)

  for (const line of [0, -1, 1.5, '42', 1_000_000_001]) {
    const result = validatePlan(planRaw({
      codeEvidence: [{ file: 'src/a.ts', line }],
    }), spec)
    assert.equal(result.ok, false, `line=${JSON.stringify(line)} 应被拒绝`)
    assert.match(errorsOf(result), /line/)
  }
})

check('validatePlan 在 spec 无效时拒绝', () => {
  assert.equal(validatePlan(planRaw(), undefined).ok, false)
  assert.equal(validatePlan(planRaw(), { acceptanceCriteria: [] }).ok, false)
})

// ── canStartAnalysis ──────────────────────────────────────────────

check('canStartAnalysis：允许未开始/失败/未发布记录，拒绝进行中与已发布', () => {
  assert.equal(canStartAnalysis(undefined), true)
  assert.equal(canStartAnalysis(null), true)
  for (const status of ['analyzed', 'failed', 'fix_failed', 'verify_failed', 'fixed', 'verified', 'verify_partial']) {
    assert.equal(canStartAnalysis({ status }), true, `${status} 应允许重新分析（未发布时）`)
  }
  for (const status of ['preparing', 'analyzing', 'fixing', 'verifying']) {
    assert.equal(canStartAnalysis({ status }), false, `${status} 不应允许重新分析`)
  }
  assert.equal(canStartAnalysis({ status: 'pr_ready' }), false)
  assert.equal(canStartAnalysis({ status: 'pr_ready', prUrl: 'https://x' }), false)
  assert.equal(canStartAnalysis({ status: 'analyzed', prUrl: 'https://x' }), false)
  assert.equal(canStartAnalysis({ status: 'analyzed', prNumber: 2 }), false)
  assert.equal(canStartAnalysis({ status: 'analyzed', publishedAt: Date.now() }), false)
})

// ── fix report / deviations / forbidden ───────────────────────────

check('A7 validateFixReportDraft 合法输入通过并规范化', () => {
  const spec = validSpecValue()
  const result = validateFixReportDraft(fixReportRaw(), spec)
  assert.equal(result.ok, true, errorsOf(result))
  assert.deepEqual(result.value.implementations[0], {
    acId: 'AC-1',
    implementation: '从 localStorage 读取并写回。',
    evidence: 'Dashboard.tsx:42',
  })
  assert.deepEqual(result.value.implementations[1], {
    acId: 'AC-2',
    implementation: '没有缓存值时使用默认范围。',
  })
})

check('A7 validateFixReportDraft 拒绝缺 AC / 重复 / 未知 / 空实现', () => {
  const spec = validSpecValue()
  const cases = [
    { implementations: [{ acId: 'AC-1', implementation: 'x' }] },
    { implementations: [
      { acId: 'AC-1', implementation: 'x' },
      { acId: 'AC-1', implementation: 'y' },
    ] },
    { implementations: [
      { acId: 'AC-1', implementation: 'x' },
      { acId: 'AC-2', implementation: 'y' },
      { acId: 'AC-9', implementation: 'z' },
    ] },
    { implementations: [
      { acId: 'AC-1', implementation: '   ' },
      { acId: 'AC-2', implementation: 'y' },
    ] },
    { implementations: [] },
    { implementations: 'nope' },
  ]
  for (const raw of cases) {
    const result = validateFixReportDraft(raw, spec)
    assert.equal(result.ok, false, `${JSON.stringify(raw)} 应被拒绝`)
    assert.ok(result.errors.length > 0)
  }
  assert.equal(validateFixReportDraft({}, spec).ok, false)
  assert.equal(validateFixReportDraft({ implementations: [] }, undefined).ok, false)
})

check('A5 diffDeviations：精确路径、目录前缀、* / ** glob 与 Windows 反斜杠', () => {
  const files = [
    'src/client/Dashboard.tsx',
    'src/client/hooks/useRange.ts',
    'src/client/readme.md',
    'src/server/a.ts',
    'docs/guide.md',
    'docs/nested/deep.md',
    'scripts/build.py',
    'src\\legacy\\old.ts',
  ]
  const scope = [
    'src/client/Dashboard.tsx',
    'src/client/hooks',
    'src/server/*.ts',
    'docs/**/*.md',
    './scripts\\build.py',
  ]
  assert.deepEqual(diffDeviations(files, scope), [
    'src/client/readme.md',
    'src/legacy/old.ts',
  ])
})

check('A5 diffDeviations：无范围时全部为偏差；结果排序去重；空输入安全', () => {
  assert.deepEqual(diffDeviations(['b.ts', 'a.ts', 'a.ts'], []), ['a.ts', 'b.ts'])
  assert.deepEqual(diffDeviations([], ['src/**']), [])
  assert.deepEqual(diffDeviations(undefined, undefined), [])
  assert.deepEqual(diffDeviations(['src/a/x.ts', 'src/a.ts', 'src/ab.ts'], ['src/a']), ['src/a.ts', 'src/ab.ts'])
  assert.deepEqual(diffDeviations(['src/a.ts'], ['src/']), [])
})

check('A6 forbiddenFixPaths：命中 workflows / actions / 锁文件 / .env / 密钥，普通源码不命中', () => {
  const files = [
    '.github/workflows/ci.yml',
    '.github/actions/setup/action.yml',
    '.gitlab-ci.yml',
    '.circleci/config.yml',
    'azure-pipelines.yml',
    'Jenkinsfile',
    'pnpm-lock.yaml',
    'packages/app/package-lock.json',
    'yarn.lock',
    'bun.lock',
    'bun.lockb',
    'Cargo.lock',
    'poetry.lock',
    '.env',
    'apps/web/.env.local',
    'certs/server.pem',
    'keys/private.key',
    'cert/x.p12',
    'src/index.js',
    'README.md',
    '.github/dependabot.yml',
    'src/env.js',
  ]
  assert.deepEqual(forbiddenFixPaths(files), [
    '.circleci/config.yml',
    '.env',
    '.github/actions/setup/action.yml',
    '.github/workflows/ci.yml',
    '.gitlab-ci.yml',
    'Cargo.lock',
    'Jenkinsfile',
    'apps/web/.env.local',
    'azure-pipelines.yml',
    'bun.lock',
    'bun.lockb',
    'certs/server.pem',
    'cert/x.p12',
    'keys/private.key',
    'packages/app/package-lock.json',
    'pnpm-lock.yaml',
    'poetry.lock',
    'yarn.lock',
  ].sort())
  assert.deepEqual(forbiddenFixPaths(['src/index.js', 'README.md']), [])
  assert.deepEqual(forbiddenFixPaths(undefined), [])
})

// ── canStartFix / verificationIsCurrent ──────────────────────────

check('A14 canStartFix：旧 analyzed 无 spec/plan 不可修复；有当前代次 spec+plan 才可', () => {
  const base = verifiedPipeline()
  assert.equal(canStartFix({ ...base, status: 'analyzed' }), true)
  assert.equal(canStartFix({ ...base, status: 'fix_failed' }), true)
  assert.equal(canStartFix({ ...base, status: 'verify_failed' }), true)
  assert.equal(canStartFix({ status: 'analyzed', summary: '旧摘要', files: [], steps: [], worktree: '/x' }), false)
  assert.equal(canStartFix({ ...base, status: 'fixing' }), false)
  assert.equal(canStartFix({ ...base, status: 'verifying' }), false)
  assert.equal(canStartFix({ ...base, status: 'pr_ready' }), false)
  assert.equal(canStartFix({ ...base, status: 'failed' }), false)
  assert.equal(canStartFix({ ...base, status: 'analyzed', analysisId: 'other' }), false)
  assert.equal(canStartFix({ ...base, status: 'analyzed', spec: { ...base.spec, analysisId: 'other' } }), false)
  assert.equal(canStartFix({ ...base, status: 'analyzed', plan: undefined }), false)
  assert.equal(canStartFix({ ...base, status: 'analyzed', spec: { ...base.spec, acceptanceCriteria: [] } }), false)
  assert.equal(canStartFix({ ...base, status: 'analyzed', analysisId: undefined }), false)
  assert.equal(canStartFix(null), false)
})

check('A14 canStartFix：旧 fixed 仅在有 spec/plan 且没有当前验证时可修复', () => {
  const base = verifiedPipeline()
  assert.equal(canStartFix({ ...base, status: 'fixed' }), false, '有当前验证时旧 fixed 不可直接修复')
  assert.equal(canStartFix({ ...base, status: 'fixed', verification: undefined }), true)
  assert.equal(canStartFix({ ...base, status: 'fixed', verification: undefined, spec: undefined }), false)
})

check('A17 verificationIsCurrent：analysisId / fixCommit / verdict 必须全部匹配', () => {
  const base = verifiedPipeline()
  assert.equal(verificationIsCurrent(base), true)
  assert.equal(verificationIsCurrent({ ...base, analysisId: 'other' }), false)
  assert.equal(verificationIsCurrent({ ...base, fixCommit: 'other' }), false)
  assert.equal(verificationIsCurrent({
    ...base,
    verification: { ...base.verification, verdict: 'unknown' },
  }), false)
  assert.equal(verificationIsCurrent({ ...base, verification: undefined }), false)
  assert.equal(verificationIsCurrent({ status: 'verified', analysisId: 'a', fixCommit: 'c' }), false)
  assert.equal(verificationIsCurrent(null), false)
})

// ── validateVerificationReport ───────────────────────────────────

check('A10 validateVerificationReport：合法输入通过、忽略 verdict/总体字段', () => {
  const spec = validSpecValue()
  const result = validateVerificationReport({
    criteria: PASS_CRITERIA,
    verdict: 'verified',
    overall: 'verified',
    notes: ' 无偏差 ',
  }, spec)
  assert.equal(result.ok, true, errorsOf(result))
  assert.deepEqual(result.value.criteria, PASS_CRITERIA)
  assert.equal(result.value.notes, '无偏差')
  assert.equal(result.value.verdict, undefined)
  assert.equal(result.value.overall, undefined)
})

check('A10 validateVerificationReport：缺 AC、重复、未知、空 evidence、非法 status 被拒', () => {
  const spec = validSpecValue()
  const cases = [
    { criteria: [PASS_CRITERIA[0]] },
    { criteria: [PASS_CRITERIA[0], PASS_CRITERIA[0]] },
    { criteria: [PASS_CRITERIA[0], { id: 'AC-9', status: 'pass', evidence: 'x' }] },
    { criteria: [PASS_CRITERIA[0], { id: 'AC-2', status: 'pass', evidence: '   ' }] },
    { criteria: [PASS_CRITERIA[0], { id: 'AC-2', status: 'passed', evidence: 'x' }] },
    { criteria: 'nope' },
    {},
    { criteria: [] },
  ]
  for (const raw of cases) {
    const result = validateVerificationReport(raw, spec)
    assert.equal(result.ok, false, `${JSON.stringify(raw)} 应被拒绝`)
    assert.ok(result.errors.length > 0)
  }
  assert.equal(validateVerificationReport({ criteria: PASS_CRITERIA }, undefined).ok, false)
})

check('FR-031 人工检查项：pass 被校验器拒绝，unverified / fail 允许', () => {
  const spec = validateSpec({
    desiredBehavior: 'x',
    acceptanceCriteria: [
      { id: 'AC-1', text: '自动', verifyBy: 'automated' },
      { id: 'AC-2', text: '人工', verifyBy: 'manual' },
    ],
  }).value
  const manualPass = validateVerificationReport({
    criteria: [
      { id: 'AC-1', status: 'pass', evidence: 'auto' },
      { id: 'AC-2', status: 'pass', evidence: 'manual' },
    ],
  }, spec)
  assert.equal(manualPass.ok, false)
  assert.match(errorsOf(manualPass), /AC-2/)
  assert.match(errorsOf(manualPass), /pass|人工/)

  for (const status of ['unverified', 'fail']) {
    const result = validateVerificationReport({
      criteria: [
        { id: 'AC-1', status: 'pass', evidence: 'auto' },
        { id: 'AC-2', status, evidence: '人工检查' },
      ],
    }, spec)
    assert.equal(result.ok, true, `${status} 应合法：${errorsOf(result)}`)
  }
})

// ── computeVerdict ────────────────────────────────────────────────

check('A9 computeVerdict：六种组合（通过/未配置/测试失败/有 fail/有 unverified）', () => {
  assert.equal(computeVerdict({ criteria: PASS_CRITERIA, testRun: PASSED_TEST_RUN }), 'verified')
  assert.equal(computeVerdict({ criteria: PASS_CRITERIA, testRun: NOT_CONFIGURED_TEST_RUN }), 'partial')
  assert.equal(computeVerdict({
    criteria: PASS_CRITERIA,
    testRun: { ...PASSED_TEST_RUN, status: 'failed', exitCode: 7 },
  }), 'failed')
  assert.equal(computeVerdict({
    criteria: [PASS_CRITERIA[0], { ...PASS_CRITERIA[1], status: 'fail' }],
    testRun: PASSED_TEST_RUN,
  }), 'failed')
  assert.equal(computeVerdict({
    criteria: [PASS_CRITERIA[0], { ...PASS_CRITERIA[1], status: 'unverified' }],
    testRun: PASSED_TEST_RUN,
  }), 'partial')
})

check('A9 computeVerdict：超时/信号/error 均 failed；空/非法输入不会 verified', () => {
  for (const status of ['timed_out', 'failed', 'error']) {
    assert.equal(computeVerdict({
      criteria: PASS_CRITERIA,
      testRun: { ...PASSED_TEST_RUN, status, timedOut: status === 'timed_out' },
    }), 'failed', `testRun.status=${status} 应为 failed`)
  }
  assert.equal(computeVerdict({
    criteria: PASS_CRITERIA,
    testRun: { ...PASSED_TEST_RUN, status: 'failed', timedOut: true, exitCode: null, signal: 'SIGKILL' },
  }), 'failed')
  assert.equal(computeVerdict({ criteria: [], testRun: PASSED_TEST_RUN }), 'failed')
  assert.equal(computeVerdict({
    criteria: [{ id: 'AC-1', status: 'bogus', evidence: 'x' }],
    testRun: PASSED_TEST_RUN,
  }), 'failed')
  assert.equal(computeVerdict({ criteria: PASS_CRITERIA, testRun: undefined }), 'partial')
})

check('FR-031 computeVerdict：存在人工检查项时总体最高 partial，即使全部报 pass 且测试通过', () => {
  const spec = validateSpec({
    desiredBehavior: 'x',
    acceptanceCriteria: [
      { id: 'AC-1', text: '自动', verifyBy: 'automated' },
      { id: 'AC-2', text: '人工', verifyBy: 'manual' },
    ],
  }).value
  const criteria = [
    { id: 'AC-1', status: 'pass', evidence: 'auto' },
    { id: 'AC-2', status: 'pass', evidence: 'manual' },
  ]
  assert.equal(computeVerdict({ criteria, testRun: PASSED_TEST_RUN, spec }), 'partial')
  assert.equal(computeVerdict({
    criteria: [criteria[0], { ...criteria[1], status: 'unverified' }],
    testRun: PASSED_TEST_RUN,
    spec,
  }), 'partial')
  assert.equal(computeVerdict({
    criteria: [criteria[0], { ...criteria[1], status: 'fail' }],
    testRun: PASSED_TEST_RUN,
    spec,
  }), 'failed')
})

// ── publishGate ───────────────────────────────────────────────────

check('A12 publishGate：verified 放行；failed 拒绝并带原因', () => {
  const verified = verifiedPipeline()
  const allowed = publishGate(verified, { confirmPartial: false, prMode: 'compare-link' })
  assert.equal(allowed.ok, true)
  assert.equal(allowed.verdict, 'verified')

  const failed = verifiedPipeline()
  failed.verification = {
    ...failed.verification,
    verdict: 'failed',
    reason: '测试命令退出码 7',
    criteria: [{ id: 'AC-1', status: 'fail', evidence: 'x' }, PASS_CRITERIA[1]],
  }
  const rejected = publishGate(failed, {})
  assert.equal(rejected.ok, false)
  assert.match(rejected.message, /退出码 7/)
})

check('A12 publishGate：partial 未确认需要 needsConfirm；confirm 或匹配 approval 放行', () => {
  const partial = partialPipeline()
  const needs = publishGate(partial, { confirmPartial: false, prMode: 'compare-link' })
  assert.equal(needs.ok, false)
  assert.equal(needs.needsConfirm, true)
  assert.match(needs.message, /部分验证/)

  const confirmed = publishGate(partial, { confirmPartial: true, prMode: 'compare-link' })
  assert.equal(confirmed.ok, true)

  const approved = partialPipeline({
    publishApproval: { analysisId: 'analysis-1', fixCommit: 'commit-1', confirmedAt: 5 },
  })
  assert.equal(publishGate(approved, { confirmPartial: false }).ok, true)

  const wrongApproval = partialPipeline({
    publishApproval: { analysisId: 'analysis-1', fixCommit: 'other', confirmedAt: 5 },
  })
  assert.equal(publishGate(wrongApproval, { confirmPartial: false }).needsConfirm, true)
})

check('A12 publishGate：缺 verification / 过期的 analysisId 或 fixCommit 一律拒绝', () => {
  const missing = verifiedPipeline({ verification: undefined })
  assert.equal(publishGate(missing, {}).ok, false)
  assert.match(publishGate(missing, {}).message, /验证结果/)

  const staleAnalysis = verifiedPipeline()
  staleAnalysis.verification = { ...staleAnalysis.verification, analysisId: 'old' }
  assert.equal(publishGate(staleAnalysis, { confirmPartial: true }).ok, false)

  const staleCommit = verifiedPipeline()
  staleCommit.verification = { ...staleCommit.verification, fixCommit: 'old-commit' }
  assert.equal(publishGate(staleCommit, { confirmPartial: true }).ok, false)

  const badVerdict = verifiedPipeline()
  badVerdict.verification = { ...badVerdict.verification, verdict: 'whatever' }
  assert.equal(publishGate(badVerdict, {}).ok, false)

  const noCommit = verifiedPipeline({ fixBranch: undefined })
  assert.equal(publishGate(noCommit, {}).ok, false)
})

check('A14/FR-024 publishGate：旧 fixed 无 verification 拒绝；即使带验证也拒绝发布', () => {
  const legacy = { status: 'fixed', fixBranch: 'fix/issue-1', fixCommit: 'commit-1' }
  const rejected = publishGate(legacy, {})
  assert.equal(rejected.ok, false)
  assert.ok(rejected.message.length > 0)

  const legacyWithVerification = verifiedPipeline({ status: 'fixed' })
  const rejectedWithVerification = publishGate(legacyWithVerification, { confirmPartial: true })
  assert.equal(rejectedWithVerification.ok, false)
  assert.match(rejectedWithVerification.message, /已修复|验证/)
})

check('A13 publishGate：已有 PR 或 pr_ready 的 compare 链接幂等早退（早于验证门）', () => {
  const pr = { status: 'pr_ready', prNumber: 2, prUrl: 'https://github.com/o/r/pull/2', fixBranch: 'fix/issue-1' }
  const prResult = publishGate(pr, {})
  assert.equal(prResult.ok, true)
  assert.equal(prResult.existing, true)
  assert.equal(prResult.prUrl, pr.prUrl)
  assert.equal(prResult.prNumber, 2)

  const compare = { status: 'pr_ready', prUrl: 'https://github.com/o/r/compare/main...fix/issue-1', fixBranch: 'fix/issue-1' }
  const compareResult = publishGate(compare, { prMode: 'compare-link' })
  assert.equal(compareResult.ok, true)
  assert.equal(compareResult.existing, true)
  assert.equal(compareResult.prUrl, compare.prUrl)

  // api 模式下 pr_ready 的 compare 链接不会早退：必须走验证门。
  assert.equal(publishGate(compare, { prMode: 'api' }).ok, false)
})

check('A12 publishGate：重新计算证据，伪造/不一致的 verdict 被拒绝', () => {
  const tampered = verifiedPipeline()
  tampered.verification = { ...tampered.verification, verdict: 'verified', testRun: NOT_CONFIGURED_TEST_RUN }
  const result = publishGate(tampered, {})
  assert.equal(result.ok, false)
  assert.match(result.message, /不一致|验证/)

  const partialTampered = partialPipeline()
  partialTampered.verification = {
    ...partialTampered.verification,
    verdict: 'partial',
    testRun: PASSED_TEST_RUN,
  }
  const result2 = publishGate(partialTampered, { confirmPartial: true })
  assert.equal(result2.ok, false)
})

check('publishGate：新发布只接受 verified/verify_partial；恢复后的 verify_failed 不得借旧 verified 通过', () => {
  const recovered = verifiedPipeline({ status: 'verify_failed' })
  const rejected = publishGate(recovered, { confirmPartial: true })
  assert.equal(rejected.ok, false)
  assert.match(rejected.message, /状态|验证/)

  for (const status of ['preparing', 'analyzing', 'analyzed', 'fixing', 'fix_failed', 'failed', 'verifying', 'fixed', 'pr_ready']) {
    const pipeline = verifiedPipeline({ status })
    assert.equal(publishGate(pipeline, { confirmPartial: true }).ok, false, `${status} 不应发布`)
  }
})

check('publishGate：配置了测试命令时，testRun.commit 必须等于当前 fixCommit', () => {
  const pipeline = verifiedPipeline()
  pipeline.verification = {
    ...pipeline.verification,
    testRun: { ...pipeline.verification.testRun, commit: 'other-commit' },
  }
  const result = publishGate(pipeline, {})
  assert.equal(result.ok, false)
  assert.match(result.message, /测试命令.*提交|提交.*测试命令/)
})

// ── buildPullRequestBody ──────────────────────────────────────────

check('A16 buildPullRequestBody：部分验证含 AC 状态/证据、未验证项、测试摘要、文件、偏差、提交', () => {
  const pipeline = partialPipeline({
    fixFiles: ['src/client/Dashboard.tsx', 'src/client/extra.ts'],
    fixSummary: '实现了范围持久化。',
    fixReport: {
      schemaVersion: 1,
      analysisId: 'analysis-1',
      fixCommit: 'commit-1',
      recordedAt: 2,
      implementations: [
        { acId: 'AC-1', implementation: '从 localStorage 恢复范围。', evidence: 'Dashboard.tsx:42' },
        { acId: 'AC-2', implementation: '默认值回退。' },
      ],
      files: ['src/client/Dashboard.tsx', 'src/client/extra.ts'],
      deviations: ['src/client/extra.ts'],
    },
  })
  pipeline.verification = {
    ...pipeline.verification,
    verdict: 'partial',
    criteria: [
      { id: 'AC-1', status: 'pass', evidence: 'Dashboard.tsx:42 读取 localStorage' },
      { id: 'AC-2', status: 'unverified', evidence: '没有配置测试命令，默认值路径没有自动覆盖' },
    ],
    testRun: NOT_CONFIGURED_TEST_RUN,
    reason: '未配置测试命令',
  }
  const body = buildPullRequestBody({ id: 12, title: '保留时间范围', summary: '刷新后范围丢失', sourceText: '原始消息' }, pipeline)
  assert.match(body, /由自动修复流水线生成（问题 #12）。/)
  assert.match(body, /## 规格/)
  assert.match(body, /刷新页面后保留上次选择的时间范围。/)
  assert.match(body, /- \[x\] AC-1 重新打开时保留上次范围。（自动测试）— 通过：Dashboard\.tsx:42 读取 localStorage/)
  assert.match(body, /- \[ \] AC-2 首次打开使用默认范围。（自动测试）— 未验证：/)
  assert.match(body, /总体结论：部分验证/)
  assert.match(body, /未配置测试命令（未运行测试命令）/)
  assert.match(body, /## 未验证项/)
  assert.match(body, /AC-2 首次打开使用默认范围。/)
  assert.match(body, /没有配置测试命令/)
  assert.match(body, /src\/client\/Dashboard\.tsx/)
  assert.match(body, /偏差文件：src\/client\/extra\.ts/)
  assert.match(body, /提交：commit-1/)
  assert.match(body, /分支：fix\/issue-1/)
  assert.match(body, /逐条实现说明/)
  assert.match(body, /从 localStorage 恢复范围。/)
})

check('A16 buildPullRequestBody：测试失败结果与输出摘要正确呈现；人工检查标为人工检查', () => {
  const pipeline = verifiedPipeline()
  pipeline.spec = {
    ...pipeline.spec,
    acceptanceCriteria: [
      { id: 'AC-1', text: '自动', verifyBy: 'automated' },
      { id: 'AC-2', text: '人工', verifyBy: 'manual' },
    ],
  }
  pipeline.verification = {
    ...pipeline.verification,
    verdict: 'failed',
    reason: '测试命令失败',
    criteria: [
      { id: 'AC-1', status: 'pass', evidence: 'ok' },
      { id: 'AC-2', status: 'unverified', evidence: '需人工检查' },
    ],
    testRun: { ...PASSED_TEST_RUN, status: 'failed', exitCode: 7, outputSummary: '1 failed', outputTruncated: false },
  }
  const body = buildPullRequestBody({ id: 3, title: 't' }, pipeline)
  assert.match(body, /人工检查/)
  assert.match(body, /总体结论：验证失败/)
  assert.match(body, /退出码 7，失败/)
  assert.match(body, /输出摘要：1 failed/)
  assert.match(body, /失败原因：测试命令失败/)
  assert.match(body, /AC-2 人工 — 需人工检查/)
  assert.match(body, /- \[ \] AC-2/)
})

check('A16 buildPullRequestBody：旧 pipeline / 空对象不抛错，不出现 undefined', () => {
  const legacy = buildPullRequestBody({ title: '只有标题' }, {})
  assert.ok(legacy.length > 0)
  assert.equal(legacy.includes('undefined'), false)
  assert.match(legacy, /验证：无验证记录（升级前遗留）/)
  assert.match(legacy, /改动文件：/)
  assert.match(legacy, /偏差文件：无/)

  const onlyIssue = buildPullRequestBody({ id: 9, title: '标题' }, undefined)
  assert.ok(onlyIssue.length > 0)
  assert.equal(onlyIssue.includes('undefined'), false)

  const noArgs = buildPullRequestBody(undefined, undefined)
  assert.ok(noArgs.length > 0)
  assert.equal(noArgs.includes('undefined'), false)
})

check('A16 buildPullRequestBody redactor：issue/spec/evidence/testRun/fixSummary 中的 secret 全部擦除为 ***', () => {
  const secret = 'sup3r-secret-value-xyz'
  const pipeline = verifiedPipeline({
    fixSummary: `修复摘要里也出现了 ${secret}`,
    fixReport: {
      schemaVersion: 1,
      analysisId: 'analysis-1',
      fixCommit: 'commit-1',
      recordedAt: 2,
      implementations: [{ acId: 'AC-1', implementation: `实现里出现 ${secret}`, evidence: `证据 ${secret}` }],
      files: ['src/client/Dashboard.tsx'],
      deviations: [],
    },
  })
  pipeline.summary = `分析摘要 ${secret}`
  pipeline.spec = {
    ...pipeline.spec,
    desiredBehavior: `期望行为里有 ${secret}`,
    acceptanceCriteria: [{ id: 'AC-1', text: `AC 文本 ${secret}`, verifyBy: 'automated' }],
    nonGoals: [`非目标 ${secret}`],
    assumptions: [`假设 ${secret}`],
  }
  pipeline.verification = {
    ...pipeline.verification,
    criteria: [{ id: 'AC-1', status: 'pass', evidence: `验证证据 ${secret}` }],
    testRun: {
      ...pipeline.verification.testRun,
      command: `node -e "console.log('${secret}')"`,
      outputSummary: `输出里出现 ${secret}`,
    },
  }
  const issue = {
    id: 1,
    title: `标题出现 ${secret}`,
    summary: `摘要出现 ${secret}`,
    sourceText: `原始消息出现 ${secret}`,
  }

  // 不传 redactor 时纯函数本身不知道 secret（契约要求生产路径传入 redactor）。
  assert.ok(buildPullRequestBody(issue, pipeline).includes(secret))

  const redacted = buildPullRequestBody(issue, pipeline, {
    redact: (value) => value.split(secret).join('***'),
  })
  assert.equal(redacted.includes(secret), false, 'PR 正文不得泄露已知 secret')
  assert.ok(redacted.includes('***'), '应保留脱敏标记')
  for (const container of ['摘要出现 ***', '原始消息出现 ***', '期望行为里有 ***', 'AC 文本 ***', '验证证据 ***', '测试命令', '输出摘要：', '修复摘要里也出现了 ***']) {
    assert.ok(redacted.includes(container), `应包含脱敏后的内容：${container}`)
  }
})

// ── runTestCommand（注入假 spawn） ─────────────────────────────────

/** 构造一个假的子进程（EventEmitter）。 */
function fakeChild(options = {}) {
  const child = new EventEmitter()
  child.stdout = new EventEmitter()
  child.stderr = new EventEmitter()
  child.killed = false
  child.kill = () => { child.killed = true; child.emit('kill-called') }
  if (options.throwOnSpawn) return child
  if (!options.hang) {
    queueMicrotask(() => {
      if (options.error) {
        child.emit('error', new Error('spawn failed'))
        return
      }
      if (options.stdout) child.stdout.emit('data', Buffer.from(options.stdout))
      if (options.stderr) child.stderr.emit('data', Buffer.from(options.stderr))
      const code = 'code' in options ? options.code : 0
      if (options.onlyExit) child.emit('exit', code, options.signal ?? null)
      else child.emit('close', code, options.signal ?? null)
    })
  }
  return child
}

check('A11 runTestCommand：退出 0 → passed；命令原样传给 spawn（不拼接其它文本）', async () => {
  const calls = []
  const result = await runTestCommand({
    command: 'pnpm test -- --runInBand',
    cwd: '/tmp/work',
    spawnImpl: (command, options) => {
      calls.push([command, options])
      return fakeChild({ code: 0, stdout: 'all good\n' })
    },
  })
  assert.equal(result.configured, true)
  assert.equal(result.ran, true)
  assert.equal(result.status, 'passed')
  assert.equal(result.exitCode, 0)
  assert.equal(result.signal, null)
  assert.equal(result.timedOut, false)
  assert.equal(result.outputSummary, 'all good\n')
  assert.equal(result.outputTruncated, false)
  assert.equal(typeof result.durationMs, 'number')
  assert.equal(result.command, 'pnpm test -- --runInBand')
  assert.equal(calls.length, 1)
  assert.equal(calls[0][0], 'pnpm test -- --runInBand')
  assert.equal(calls[0][1].cwd, '/tmp/work')
  assert.equal(calls[0][1].shell, true)
  assert.equal(result.commit, undefined, 'commit 由调用方补')
})

check('A11 runTestCommand：退出码非零 → failed(exitCode)；stderr 合并进摘要', async () => {
  const result = await runTestCommand({
    command: 'pnpm test',
    cwd: '/tmp/work',
    spawnImpl: () => fakeChild({ code: 7, stdout: '1 failed\n', stderr: 'detail\n' }),
  })
  assert.equal(result.status, 'failed')
  assert.equal(result.exitCode, 7)
  assert.equal(result.signal, null)
  assert.equal(result.timedOut, false)
  assert.match(result.outputSummary, /1 failed/)
  assert.match(result.outputSummary, /detail/)
})

check('A11 runTestCommand：被信号终止 → failed 且保留 signal', async () => {
  const result = await runTestCommand({
    command: 'pnpm test',
    cwd: '/tmp/work',
    spawnImpl: () => fakeChild({ code: null, signal: 'SIGTERM' }),
  })
  assert.equal(result.status, 'failed')
  assert.equal(result.signal, 'SIGTERM')
  assert.equal(result.exitCode, null)
})

check('A11 runTestCommand：超时 → timed_out、timedOut=true 且调用 kill', async () => {
  let child
  const result = await runTestCommand({
    command: 'sleep forever',
    cwd: '/tmp/work',
    timeoutMs: 20,
    spawnImpl: () => (child = fakeChild({ hang: true })),
  })
  assert.equal(result.status, 'timed_out')
  assert.equal(result.timedOut, true)
  assert.equal(result.exitCode, null)
  assert.equal(child.killed, true)
})

check('A11 runTestCommand：大量输出 → outputTruncated=true 且摘要不超 maxOutputBytes', async () => {
  const huge = 'x'.repeat(200_000)
  const result = await runTestCommand({
    command: 'noisy',
    cwd: '/tmp/work',
    maxOutputBytes: 1024,
    spawnImpl: () => fakeChild({ code: 0, stdout: huge }),
  })
  assert.equal(result.status, 'passed')
  assert.equal(result.outputTruncated, true)
  assert.ok(Buffer.byteLength(result.outputSummary, 'utf8') <= 1024)
  assert.equal(result.outputSummary.length, 1024)

  const defaults = await runTestCommand({
    command: 'default cap',
    cwd: '/tmp/work',
    spawnImpl: () => fakeChild({ code: 0, stdout: 'y'.repeat(DEFAULT_TEST_OUTPUT_BYTES + 10) }),
  })
  assert.equal(defaults.outputTruncated, true)
  assert.ok(Buffer.byteLength(defaults.outputSummary, 'utf8') <= DEFAULT_TEST_OUTPUT_BYTES)
  assert.equal(DEFAULT_TEST_TIMEOUT_MS, 10 * 60_000)
  assert.equal(DEFAULT_TEST_OUTPUT_BYTES, 16 * 1024)
})

check('A11 runTestCommand：spawn error → status=error', async () => {
  const fromEvent = await runTestCommand({
    command: 'missing',
    cwd: '/tmp/work',
    spawnImpl: () => fakeChild({ error: true }),
  })
  assert.equal(fromEvent.status, 'error')
  assert.equal(fromEvent.exitCode, null)
  assert.equal(fromEvent.outputSummary, '')

  const fromThrow = await runTestCommand({
    command: 'missing',
    cwd: '/tmp/work',
    spawnImpl: () => { throw new Error('ENOENT') },
  })
  assert.equal(fromThrow.status, 'error')
  assert.equal(fromThrow.ran, true)

  const noChild = await runTestCommand({
    command: 'missing',
    cwd: '/tmp/work',
    spawnImpl: () => null,
  })
  assert.equal(noChild.status, 'error')
})

check('A11 runTestCommand：只发 exit 不发 close 的假 child 也能收尾', async () => {
  const result = await runTestCommand({
    command: 'echo ok',
    cwd: '/tmp/work',
    spawnImpl: () => fakeChild({ code: 0, stdout: 'ok', onlyExit: true }),
  })
  assert.equal(result.status, 'passed')
  assert.equal(result.outputSummary, 'ok')
})

// ── 002 SDD：validateBrief / 路径 / 变更分类 / 历史 / 发布门 / PR 正文 ───────

function briefRaw(overrides = {}) {
  return {
    summary: '  错误码被归为 other，应归类到参数校验类并补测试。 ',
    featurePaths: [
      { path: ' specs/001-existing ', action: 'modify' },
      { path: 'specs/003-new-feature', action: 'create' },
    ],
    candidates: [],
    ...overrides,
  }
}

function sddVerifiedPipeline(overrides = {}) {
  const featurePaths = [{ path: 'specs/001-existing', action: 'modify' }]
  return verifiedPipeline({
    sdd: { schemaVersion: 1, analysisId: 'analysis-1', mode: 'auto', enabled: true, hasSpecify: true, baseSha: 'base-1', detectedAt: 1 },
    brief: {
      schemaVersion: 2,
      analysisId: 'analysis-1',
      summary: '分析结果：根因在 value 初始为 1。',
      featurePaths,
      candidates: [],
      recordedAt: 1,
    },
    sddChanges: {
      schemaVersion: 1,
      analysisId: 'analysis-1',
      fixCommit: 'commit-1',
      features: [{
        path: 'specs/001-existing',
        action: 'modify',
        files: ['specs/001-existing/spec.md', 'specs/001-existing/plan.md', 'specs/001-existing/tasks.md'],
        created: [],
      }],
      recordedAt: 1,
    },
    ...overrides,
  })
}

check('validateFeaturePath：路径形态/长度/越界全部拒绝，合法路径 trim 后通过', () => {
  assert.equal(validateFeaturePath(' specs/001-usage-dashboard ').ok, true)
  assert.equal(validateFeaturePath('specs/1234-a-b-2').value, 'specs/1234-a-b-2')
  for (const bad of [
    '', '   ', 'specs/01-x', 'specs/1-x', 'specs/001-', 'specs/001-Usage', 'specs/001-a_b',
    'specs/001-a/b', 'specs/001-a/', '/specs/001-a', 'C:/specs/001-a', 'specs\\001-a',
    'specs/001-a/../b', 'specs/./001-a', 'specs//001-a', 'specs/001-a b', 'specs/001-a:b',
    'specs/001-中文', 'src/001-a', 'specs/001-a\tb',
  ]) {
    assert.equal(validateFeaturePath(bad).ok, false, `应拒绝路径：${JSON.stringify(bad)}`)
  }
  assert.equal(validateFeaturePath('specs/001-' + 'a'.repeat(61)).ok, false)
  assert.equal(validateFeaturePath('specs/001-' + 'a'.repeat(60)).ok, true)
  assert.equal(validateFeaturePath('specs/' + '1'.repeat(120)).ok, false)
  assert.equal(validateFeaturePath(123).ok, false)
})

check('validateBrief：新 summary 形状通过并 trim，忽略 raw 的插件字段与旧字段', () => {
  const result = validateBrief({
    ...briefRaw(),
    schemaVersion: 99,
    analysisId: 'fake',
    recordedAt: 1,
    analysis: '旧分析字段（应忽略）',
    direction: '旧方向字段（应忽略）',
  }, { sddEnabled: true })
  assert.equal(result.ok, true, errorsOf(result))
  assert.equal(result.value.summary, '错误码被归为 other，应归类到参数校验类并补测试。')
  assert.deepEqual(result.value.featurePaths, [
    { path: 'specs/001-existing', action: 'modify' },
    { path: 'specs/003-new-feature', action: 'create' },
  ])
  assert.deepEqual(result.value.candidates, [])
  assert.equal(result.value.analysis, undefined)
  assert.equal(result.value.direction, undefined)
  assert.equal(result.value.schemaVersion, undefined)
  assert.equal(result.value.analysisId, undefined)
  assert.equal(result.value.recordedAt, undefined)
  assert.deepEqual(Object.keys(result.value).sort(), ['candidates', 'featurePaths', 'summary'])
  const off = validateBrief({ summary: 'a', featurePaths: [] }, { sddEnabled: false })
  assert.equal(off.ok, true, errorsOf(off))
  assert.equal(off.value.summary, 'a')
})

check('validateBrief：缺字段/错误类型/空/旧形状/超长/未知 action/重复/越界/SDD 开闭约束', () => {
  const invalid = [
    [null, 'brief 必须是对象'],
    [{}, 'summary'],
    [{ ...briefRaw(), summary: undefined }, 'summary'],
    [{ ...briefRaw(), summary: 1 }, 'summary'],
    [{ ...briefRaw(), summary: '' }, '不能为空'],
    [{ ...briefRaw(), summary: '  \n\t  ' }, '不能为空'],
    [{ ...briefRaw(), summary: 'x'.repeat(301) }, '简述最多 300 字'],
    [{ analysis: '旧分析', direction: '旧方向', featurePaths: [] }, '旧格式 analysis/direction 已不再接受'],
    [{ ...briefRaw(), featurePaths: undefined }, 'featurePaths'],
    [{ ...briefRaw(), featurePaths: 'specs/001-x' }, 'featurePaths'],
    [{ ...briefRaw(), featurePaths: [{ path: 'specs/001-x', action: 'delete' }] }, 'action'],
    [{ ...briefRaw(), featurePaths: [null] }, '对象'],
    [{ ...briefRaw(), featurePaths: [{ path: '', action: 'modify' }] }, '不能为空'],
    [{ ...briefRaw(), featurePaths: [{ path: 'specs/001-x', action: 'modify' }, { path: 'specs/001-x', action: 'create' }] }, '重复'],
    [{ ...briefRaw(), featurePaths: Array.from({ length: 9 }, (_, i) => ({ path: `specs/00${i + 1}-x`, action: 'create' })) }, '最多 8'],
  ]
  for (const [raw, pattern] of invalid) {
    const result = validateBrief(raw, { sddEnabled: true })
    assert.equal(result.ok, false, `应拒绝：${JSON.stringify(raw)}`)
    assert.equal(result.value, undefined)
    assert.match(errorsOf(result), new RegExp(pattern), `错误应包含 ${pattern}：${errorsOf(result)}`)
  }
  const legacyOnly = validateBrief({ analysis: '旧分析', direction: '旧方向', featurePaths: [] }, { sddEnabled: false })
  assert.equal(legacyOnly.ok, false)
  assert.match(errorsOf(legacyOnly), /summary/)
  assert.match(errorsOf(legacyOnly), /旧格式 analysis\/direction 已不再接受/)
  const emptyOn = validateBrief({ ...briefRaw(), featurePaths: [] }, { sddEnabled: true })
  assert.equal(emptyOn.ok, false)
  assert.match(errorsOf(emptyOn), /未给出 feature 路径/)
  const nonEmptyOff = validateBrief(briefRaw(), { sddEnabled: false })
  assert.equal(nonEmptyOff.ok, false)
  assert.match(errorsOf(nonEmptyOff), /未启用 SDD/)
  const oneBad = validateBrief({
    ...briefRaw(),
    featurePaths: [{ path: 'bad', action: 'modify' }, { path: 'specs/002-x', action: 'create' }],
  }, { sddEnabled: true })
  assert.equal(oneBad.ok, false)
  assert.match(errorsOf(oneBad), /featurePaths\[0\]/)
  const many = validateBrief({
    ...briefRaw(),
    summary: '',
    featurePaths: [{ path: 'bad', action: 'nope' }],
  }, { sddEnabled: true })
  assert.equal(many.ok, false)
  assert.ok((many.errors ?? []).length >= 3, '应一次列出多项错误')
})

check('validateBrief summary：300/301 边界按 Unicode code point，trim、内部空白/换行与不截断', () => {
  const ascii300 = 'a'.repeat(300)
  const okAscii = validateBrief({ summary: `  ${ascii300}  `, featurePaths: [] }, { sddEnabled: false })
  assert.equal(okAscii.ok, true, errorsOf(okAscii))
  assert.equal(okAscii.value.summary, ascii300)
  assert.equal(okAscii.value.summary.length, 300)
  const badAscii = validateBrief({ summary: 'a'.repeat(301), featurePaths: [] }, { sddEnabled: false })
  assert.equal(badAscii.ok, false)
  assert.match(errorsOf(badAscii), /简述最多 300 字（brief\.summary 当前 301 字）/)
  assert.equal(badAscii.value, undefined, '超长不得静默截断/写半成品')

  const emoji300 = '😀'.repeat(300)
  const okEmoji = validateBrief({ summary: emoji300, featurePaths: [] }, { sddEnabled: false })
  assert.equal(okEmoji.ok, true, errorsOf(okEmoji))
  assert.equal(okEmoji.value.summary, emoji300)
  assert.equal(Array.from(okEmoji.value.summary).length, 300)
  assert.equal(okEmoji.value.summary.length, 600, 'UTF-16 码元数是 600，但按 code point 应通过')
  const badEmoji = validateBrief({ summary: '😀'.repeat(301), featurePaths: [] }, { sddEnabled: false })
  assert.equal(badEmoji.ok, false)
  assert.match(errorsOf(badEmoji), /简述最多 300 字（brief\.summary 当前 301 字）/)

  const multiline = validateBrief({ summary: '  第一行\n第二行\r\n第三行  ', featurePaths: [] }, { sddEnabled: false })
  assert.equal(multiline.ok, true, errorsOf(multiline))
  assert.equal(multiline.value.summary, '第一行\n第二行\r\n第三行', 'trim 不改内部空白/换行，也不改写存储文本')
  assert.equal(Array.from(multiline.value.summary).length, '第一行'.length + 1 + '第二行'.length + 2 + '第三行'.length)
})

check('validateBrief candidates：仅展示、最多 5、语法合法、不得与 featurePaths/自身重复、关闭时为空', () => {
  const ok = validateBrief({ ...briefRaw(), candidates: ['specs/004-maybe'] }, { sddEnabled: true })
  assert.equal(ok.ok, true, errorsOf(ok))
  assert.deepEqual(ok.value.candidates, ['specs/004-maybe'])
  assert.equal(validateBrief({ ...briefRaw(), candidates: ['specs/004-a', 'specs/004-b', 'specs/004-c', 'specs/004-d', 'specs/004-e', 'specs/004-f'] }, { sddEnabled: true }).ok, false)
  assert.equal(validateBrief({ ...briefRaw(), candidates: ['specs/bad'] }, { sddEnabled: true }).ok, false)
  assert.equal(validateBrief({ ...briefRaw(), candidates: ['specs/004-a', 'specs/004-a'] }, { sddEnabled: true }).ok, false)
  const duplicateTarget = validateBrief({ ...briefRaw(), candidates: ['specs/001-existing'] }, { sddEnabled: true })
  assert.equal(duplicateTarget.ok, false)
  assert.match(errorsOf(duplicateTarget), /candidates 不能与 featurePaths 重复/)
  const disabledWithCandidates = validateBrief({ summary: 'a', featurePaths: [], candidates: ['specs/004-maybe'] }, { sddEnabled: false })
  assert.equal(disabledWithCandidates.ok, false)
  assert.match(errorsOf(disabledWithCandidates), /未启用 SDD/)
  // candidates 绝不进入 value.featurePaths。
  assert.equal(ok.value.featurePaths.some((item) => item.path === 'specs/004-maybe'), false)
})

check('validateStoredBrief：新 v2 与旧 002 v1 双形状兼容，不依赖 schemaVersion，不改入参', () => {
  const v2Raw = { ...briefRaw(), schemaVersion: 2, analysisId: 'analysis-1', recordedAt: 1 }
  const v2 = validateStoredBrief(v2Raw, { sddEnabled: true })
  assert.equal(v2.ok, true, errorsOf(v2))
  assert.equal(v2.value.legacy, false)
  assert.equal(v2.value.summary, '错误码被归为 other，应归类到参数校验类并补测试。')
  assert.equal(v2.value.analysis, undefined)
  assert.equal(v2.value.direction, undefined)
  assert.deepEqual(v2.value.featurePaths, [
    { path: 'specs/001-existing', action: 'modify' },
    { path: 'specs/003-new-feature', action: 'create' },
  ])

  const legacyRaw = {
    schemaVersion: 1,
    analysisId: 'analysis-1',
    analysis: '  旧分析结果  ',
    direction: '  旧修复方向  ',
    featurePaths: [{ path: 'specs/001-existing', action: 'modify' }],
    candidates: [],
    recordedAt: 1,
  }
  const snapshot = JSON.parse(JSON.stringify(legacyRaw))
  const legacy = validateStoredBrief(legacyRaw, { sddEnabled: true })
  assert.equal(legacy.ok, true, errorsOf(legacy))
  assert.equal(legacy.value.legacy, true)
  assert.equal(legacy.value.analysis, '旧分析结果')
  assert.equal(legacy.value.direction, '旧修复方向')
  assert.equal(legacy.value.summary, undefined)
  assert.deepEqual(legacyRaw, snapshot, '不得修改/迁移旧记录')
  // 形状兼容不依赖 schemaVersion；旧记录无版本号也可以。
  const noVersion = { analysis: 'a', direction: 'b', featurePaths: [] }
  assert.equal(validateStoredBrief(noVersion, { sddEnabled: false }).ok, true)
  assert.equal(validateStoredBrief(noVersion, { sddEnabled: false }).value.legacy, true)
  // 旧 002 在 SDD 关闭时也是合法已存形状（featurePaths/candidates 为空）。
  assert.equal(validateStoredBrief({ analysis: 'a', direction: 'b', featurePaths: [] }, { sddEnabled: false }).ok, true)
  // 新报告严格校验器仍拒绝旧形状-only。
  assert.equal(validateBrief(legacyRaw, { sddEnabled: true }).ok, false)
  // 新旧并存时 summary 优先，不回退旧字段。
  const both = validateStoredBrief({ ...legacyRaw, summary: '  新简述  ' }, { sddEnabled: true })
  assert.equal(both.ok, true, errorsOf(both))
  assert.equal(both.value.legacy, false)
  assert.equal(both.value.summary, '新简述')
  assert.equal(both.value.analysis, undefined)
})

check('validateStoredBrief：旧字段空/缺失/超长、summary 空/301、路径/候选规则与 SDD 约束仍生效', () => {
  const legacyBase = {
    analysis: '旧分析',
    direction: '旧方向',
    featurePaths: [{ path: 'specs/001-existing', action: 'modify' }],
    candidates: [],
  }
  const invalid = [
    [null, 'brief 必须是对象'],
    [{ ...legacyBase, analysis: undefined }, /analysis/],
    [{ ...legacyBase, direction: undefined }, /direction/],
    [{ ...legacyBase, analysis: '   ' }, /analysis/],
    [{ ...legacyBase, direction: '\n\t' }, /direction/],
    [{ ...legacyBase, analysis: 'x'.repeat(1001) }, /1000/],
    [{ ...legacyBase, direction: 'x'.repeat(1001) }, /1000/],
    [{ summary: '', featurePaths: [] }, /summary/],
    [{ summary: '   ', featurePaths: [] }, /summary/],
    [{ ...legacyBase, summary: 'x'.repeat(301) }, /简述最多 300 字/],
    [{ ...legacyBase, summary: 'x'.repeat(301), analysis: 'a', direction: 'b' }, /简述最多 300 字/],
    [{ ...legacyBase, featurePaths: [] }, /未给出 feature 路径/],
    [{ ...legacyBase, featurePaths: [{ path: '../hack', action: 'modify' }] }, /featurePaths/],
  ]
  for (const [raw, pattern] of invalid) {
    const result = validateStoredBrief(raw, { sddEnabled: true })
    assert.equal(result.ok, false, `应拒绝：${JSON.stringify(raw)}`)
    assert.equal(result.value, undefined)
    assert.match(errorsOf(result), pattern instanceof RegExp ? pattern : new RegExp(pattern), `错误应匹配 ${pattern}：${errorsOf(result)}`)
  }
  const offWithCandidates = validateStoredBrief({ ...legacyBase, candidates: ['specs/004-maybe'] }, { sddEnabled: false })
  assert.equal(offWithCandidates.ok, false)
  assert.match(errorsOf(offWithCandidates), /未启用 SDD/)
  const legacySddOff = validateStoredBrief({ analysis: 'a', direction: 'b', featurePaths: [], candidates: [] }, { sddEnabled: false })
  assert.equal(legacySddOff.ok, true, errorsOf(legacySddOff))
  // 旧分支各 1000 UTF-16 码元仍接受（原 002 规则）。
  const limit = validateStoredBrief({ analysis: 'x'.repeat(1000), direction: 'y'.repeat(1000), featurePaths: [] }, { sddEnabled: false })
  assert.equal(limit.ok, true, errorsOf(limit))
  // 有合法 summary 时，额外的旧字段不参与校验/返回。
  const preferSummary = validateStoredBrief({
    summary: '新简述',
    analysis: 'x'.repeat(1001),
    direction: 'y'.repeat(1001),
    featurePaths: [],
  }, { sddEnabled: false })
  assert.equal(preferSummary.ok, true, errorsOf(preferSummary))
  assert.equal(preferSummary.value.legacy, false)
  assert.equal(preferSummary.value.summary, '新简述')
  // 候选与 featurePaths 仍然不得重复。
  const dup = validateStoredBrief({
    ...legacyBase,
    candidates: ['specs/001-existing'],
  }, { sddEnabled: true })
  assert.equal(dup.ok, false)
  assert.match(errorsOf(dup), /candidates 不能与 featurePaths 重复/)
})

check('isAllowedSddDoc：目标 feature 下非 checklist 的 Markdown 才允许', () => {
  const target = 'specs/001-existing'
  assert.equal(isAllowedSddDoc(target, 'specs/001-existing/spec.md'), true)
  assert.equal(isAllowedSddDoc(target, 'specs/001-existing/notes/extra.md'), true)
  assert.equal(isAllowedSddDoc(target, 'specs/001-existing/checklists/requirements.md'), false)
  assert.equal(isAllowedSddDoc(target, 'specs/001-existing/checklist-notes.md'), false)
  assert.equal(isAllowedSddDoc(target, 'specs/001-existing/Checklist.MD'), false)
  assert.equal(isAllowedSddDoc(target, 'specs/001-existing/notes.txt'), false)
  assert.equal(isAllowedSddDoc(target, 'specs/002-other/spec.md'), false)
  assert.equal(isAllowedSddDoc(target, 'specs/001-existing'), false)
  assert.equal(isAllowedSddDoc(target, 'src/a.md'), false)
})

check('classifySddChangeSet：授权目标 .md（A/M/T）允许；其它 SDD 路径按规则违规', () => {
  const targets = [
    { path: 'specs/001-existing', action: 'modify' },
    { path: 'specs/003-new', action: 'create' },
  ]
  const allowed = classifySddChangeSet({
    enabled: true,
    targets,
    changes: [
      { file: 'specs/001-existing/spec.md', status: 'M' },
      { file: 'specs/001-existing/plan.md', status: 'M' },
      { file: 'specs/001-existing/tasks.md', status: 'M' },
      { file: 'specs/001-existing/notes/extra.md', status: 'A' },
      { file: 'specs/003-new/spec.md', status: 'A' },
      { file: 'src/app.js', status: 'M' },
    ],
  })
  assert.deepEqual(allowed.violations, [])
  assert.deepEqual(allowed.sddFiles, [
    'specs/001-existing/notes/extra.md',
    'specs/001-existing/plan.md',
    'specs/001-existing/spec.md',
    'specs/001-existing/tasks.md',
    'specs/003-new/spec.md',
  ])
  assert.equal(allowed.allowed.find((entry) => entry.file === 'specs/003-new/spec.md').status, 'A')
  const cases = [
    [{ file: '.specify/memory/constitution.md', status: 'M' }, 'protected-path'],
    [{ file: '.specify/templates/spec-template.md', status: 'M' }, 'protected-path'],
    [{ file: '.specify/scripts/check.sh', status: 'M' }, 'protected-path'],
    [{ file: 'specs/002-other/spec.md', status: 'M' }, 'outside-feature'],
    [{ file: 'specs/README.md', status: 'A' }, 'outside-feature'],
    [{ file: 'specs/001-existing/checklists/requirements.md', status: 'M' }, 'checklist'],
    [{ file: 'specs/001-existing/checklist-notes.md', status: 'A' }, 'checklist'],
    [{ file: 'specs/001-existing/Checklist.MD', status: 'A' }, 'checklist'],
    [{ file: 'specs/001-existing/notes.tmp', status: 'A' }, 'outside-feature'],
    [{ file: 'specs/001-existing/spec.md', status: 'D' }, 'deleted-doc'],
    [{ file: 'specs/002-other/spec.md', status: 'D' }, 'outside-feature'],
    [{ file: 'specs/001-existing/checklists/requirements.md', status: 'D' }, 'checklist'],
  ]
  for (const [change, expectedRule] of cases) {
    const result = classifySddChangeSet({ enabled: true, targets, changes: [change] })
    assert.equal(result.sddFiles.length, 0, `不应允许：${JSON.stringify(change)}`)
    assert.equal(result.violations.length, 1, `应有一条违规：${JSON.stringify(change)}`)
    assert.equal(result.violations[0].rule, expectedRule, `规则不符：${JSON.stringify(change)}`)
    assert.equal(result.violations[0].file, change.file)
    assert.equal(typeof result.violations[0].reason, 'string')
  }
  const rename = classifySddChangeSet({
    enabled: true,
    targets,
    changes: [
      { file: 'specs/001-existing/spec.md', status: 'D' },
      { file: 'specs/001-existing/renamed.md', status: 'A' },
    ],
  })
  assert.equal(rename.violations.some((item) => item.rule === 'deleted-doc'), true)
})

check('classifySddChangeSet：SDD 关闭时任何 specs/.specify 改动违规（sdd-disabled-write）', () => {
  const result = classifySddChangeSet({
    enabled: false,
    targets: [],
    changes: [
      { file: 'specs/001-existing/spec.md', status: 'M' },
      { file: '.specify/memory/constitution.md', status: 'M' },
      { file: 'src/app.js', status: 'M' },
    ],
  })
  assert.deepEqual(result.sddFiles, [])
  assert.deepEqual(result.violations.map((item) => item.rule), ['sdd-disabled-write', 'sdd-disabled-write'])
  assert.deepEqual(result.violations.map((item) => item.file), ['specs/001-existing/spec.md', '.specify/memory/constitution.md'])
})

check('missingRequiredSddDocs：三份必需文档必须在 HEAD 存在且本次实际改动（create 必须本轮新建）', () => {
  const target = [{ path: 'specs/001-existing', action: 'modify' }]
  const all = ['specs/001-existing/spec.md', 'specs/001-existing/plan.md', 'specs/001-existing/tasks.md']
  assert.deepEqual(missingRequiredSddDocs({ targets: target, existing: all, changed: all }), [])
  const noSpec = missingRequiredSddDocs({ targets: target, existing: all.slice(1), changed: all.slice(1) })
  assert.equal(noSpec.length, 1)
  assert.equal(noSpec[0].rule, 'missing-required')
  assert.match(noSpec[0].reason, /spec\.md/)
  const unchangedTasks = missingRequiredSddDocs({ targets: target, existing: all, changed: all.slice(0, 2) })
  assert.equal(unchangedTasks.length, 1)
  assert.match(unchangedTasks[0].reason, /未在本次修复中实际改动/)
  assert.match(unchangedTasks[0].reason, /tasks\.md/)
  const created = ['specs/001-existing/plan.md', 'specs/001-existing/tasks.md']
  const filled = missingRequiredSddDocs({
    targets: target,
    existing: all,
    changed: all,
    created: created,
  })
  assert.deepEqual(filled, [], 'modify 的既有 plan/tasks 允许本轮创建后满足')
  const createTargets = [{ path: 'specs/003-new', action: 'create' }]
  const createFiles = ['specs/003-new/spec.md', 'specs/003-new/plan.md', 'specs/003-new/tasks.md']
  assert.deepEqual(missingRequiredSddDocs({
    targets: createTargets,
    existing: createFiles,
    changed: createFiles,
    created: createFiles,
  }), [])
  const createNotNew = missingRequiredSddDocs({
    targets: createTargets,
    existing: createFiles,
    changed: createFiles,
    created: createFiles.slice(0, 1),
  })
  assert.equal(createNotNew.length, 2)
  assert.match(createNotNew[0].reason, /本轮新建/)
})

check('isAppendOnlyTasks：只允许相同内容或末尾追加（CRLF 归一化）', () => {
  const old = '# 任务\n\n- [x] T001 旧\n'
  assert.equal(isAppendOnlyTasks(old, old), true)
  assert.equal(isAppendOnlyTasks(old, old + '- [ ] T002 新\n'), true)
  assert.equal(isAppendOnlyTasks(old.replace(/\n/g, '\r\n'), old + '- [ ] T002 新\n'), true)
  assert.equal(isAppendOnlyTasks(old, old.replace('T001', 'T001x')), false)
  assert.equal(isAppendOnlyTasks(old, '# 任务\n\n'), false)
  assert.equal(isAppendOnlyTasks(old, ''), false)
  assert.equal(isAppendOnlyTasks(old, old + '新增一行'), true)
  assert.equal(isAppendOnlyTasks('', 'anything'), true)
})

check('sddHistoryViolations：tasks 只能追加；其它既有文档不得清空或删除 Markdown 标题', () => {
  const oldTasks = '# 任务\n\n## 一\n\n- [x] T001\n'
  assert.deepEqual(sddHistoryViolations({ file: 'specs/001-x/tasks.md', oldText: oldTasks, newText: oldTasks + '\n- [ ] T002\n' }), [])
  const rewritten = sddHistoryViolations({ file: 'specs/001-x/tasks.md', oldText: oldTasks, newText: '# 任务\n\n- [ ] T002\n' })
  assert.equal(rewritten[0].rule, 'tasks-not-append')
  const oldSpec = '# 规格\n\n## 行为\n\n旧正文\n\n### 验收\n\n- 旧\n'
  assert.deepEqual(sddHistoryViolations({ file: 'specs/001-x/spec.md', oldText: oldSpec, newText: oldSpec + '\n追加记录\n' }), [])
  assert.deepEqual(sddHistoryViolations({
    file: 'specs/001-x/spec.md',
    oldText: oldSpec,
    newText: oldSpec.replace('旧正文', '新正文'),
  }), [])
  const removed = sddHistoryViolations({
    file: 'specs/001-x/spec.md',
    oldText: oldSpec,
    newText: '# 规格\n\n## 行为\n\n新正文\n',
  })
  assert.equal(removed.length, 1)
  assert.equal(removed[0].rule, 'history-removed')
  assert.match(removed[0].reason, /验收/)
  const emptied = sddHistoryViolations({ file: 'specs/001-x/spec.md', oldText: oldSpec, newText: '   \n' })
  assert.equal(emptied[0].rule, 'history-removed')
})

check('publishGate：SDD 启用必须有当前 fixCommit 的 sddChanges 且覆盖 brief 全部目标与必需文档', () => {
  const good = sddVerifiedPipeline()
  assert.equal(publishGate(good, {}).ok, true)
  const missingChanges = sddVerifiedPipeline({ sddChanges: undefined })
  assert.equal(publishGate(missingChanges, {}).ok, false)
  assert.match(publishGate(missingChanges, {}).message, /SDD 文档变更记录/)
  assert.equal(publishGate(sddVerifiedPipeline({ sddChanges: { ...good.sddChanges, analysisId: 'old' } }), {}).ok, false)
  assert.equal(publishGate(sddVerifiedPipeline({ sddChanges: { ...good.sddChanges, fixCommit: 'old' } }), {}).ok, false)
  assert.equal(publishGate(sddVerifiedPipeline({ sddChanges: { ...good.sddChanges, features: [] } }), {}).ok, false)
  assert.equal(publishGate(sddVerifiedPipeline({
    sddChanges: { ...good.sddChanges, features: [{ ...good.sddChanges.features[0], action: 'create' }] },
  }), {}).ok, false, 'action 必须与 brief 一致')
  assert.equal(publishGate(sddVerifiedPipeline({
    sddChanges: { ...good.sddChanges, features: [{ ...good.sddChanges.features[0], path: 'specs/002-other' }] },
  }), {}).ok, false, 'path 必须与 brief 一致')
  assert.equal(publishGate(sddVerifiedPipeline({
    sddChanges: {
      ...good.sddChanges,
      features: [{
        ...good.sddChanges.features[0],
        files: ['specs/001-existing/spec.md', 'specs/001-existing/plan.md'],
      }],
    },
  }), {}).ok, false, 'features.files 必须覆盖 spec/plan/tasks')
  // 旧记录（无 sdd）不加 SDD 门。
  assert.equal(publishGate(verifiedPipeline(), {}).ok, true)
  // sdd.enabled=false 不要求 sddChanges。
  assert.equal(publishGate(verifiedPipeline({ sdd: { enabled: false } }), {}).ok, true)
  // 幂等早退保护旧 PR：即使 SDD 启用且 sddChanges 缺失也返回已有链接。
  const existing = publishGate(sddVerifiedPipeline({
    sddChanges: undefined,
    prNumber: 3,
    prUrl: 'https://github.com/o/r/pull/3',
  }), {})
  assert.equal(existing.ok, true)
  assert.equal(existing.existing, true)
  // partial 确认逻辑不变；SDD 记录匹配时仍需要确认。
  const partial = partialPipeline({
    sdd: good.sdd,
    brief: good.brief,
    sddChanges: good.sddChanges,
  })
  assert.equal(publishGate(partial, { confirmPartial: false }).needsConfirm, true)
  assert.equal(publishGate(partial, { confirmPartial: true }).ok, true)
  assert.equal(publishGate({ ...partial, sddChanges: undefined }, { confirmPartial: true }).ok, false)
})

check('buildPullRequestBody：仅当前 sddChanges 输出「SDD 文档变更」小节；不匹配时不输出空小节', () => {
  const good = sddVerifiedPipeline()
  const issue = { id: 1, title: 't' }
  const body = buildPullRequestBody(issue, good)
  assert.match(body, /## SDD 文档变更/)
  assert.match(body, /修改 `specs\/001-existing`/)
  assert.match(body, /specs\/001-existing\/spec\.md/)
  assert.equal(body.includes('undefined'), false)
  const create = buildPullRequestBody(issue, sddVerifiedPipeline({
    brief: {
      ...good.brief,
      featurePaths: [{ path: 'specs/003-new', action: 'create' }],
    },
    sddChanges: {
      ...good.sddChanges,
      features: [{
        path: 'specs/003-new',
        action: 'create',
        files: ['specs/003-new/spec.md', 'specs/003-new/plan.md', 'specs/003-new/tasks.md'],
        created: ['specs/003-new/spec.md', 'specs/003-new/plan.md', 'specs/003-new/tasks.md'],
      }],
    },
  }))
  assert.match(create, /新建 `specs\/003-new`/)
  assert.match(create, /specs\/003-new\/tasks\.md/)
  for (const variant of [
    sddVerifiedPipeline({ sddChanges: undefined }),
    sddVerifiedPipeline({ sddChanges: { ...good.sddChanges, analysisId: 'old' } }),
    sddVerifiedPipeline({ sddChanges: { ...good.sddChanges, fixCommit: 'old' } }),
    verifiedPipeline(),
    verifiedPipeline({ sddChanges: good.sddChanges, analysisId: undefined }),
  ]) {
    assert.equal(variant ? buildPullRequestBody(issue, variant).includes('## SDD 文档变更') : false, false)
  }
  // 已有的 fixFiles/偏差章节不变，SDD 文件也在改动文件里。
  assert.match(body, /改动文件：/)
  assert.match(body, /偏差文件：/)
  // 新增字段同样经过 redactor。
  const secret = 'sdd-secret-value-123'
  const redacted = buildPullRequestBody(issue, sddVerifiedPipeline({
    sddChanges: {
      ...good.sddChanges,
      features: [{
        ...good.sddChanges.features[0],
        files: [...good.sddChanges.features[0].files, `specs/001-existing/${secret}.md`],
      }],
    },
  }), { redact: (value) => value.split(secret).join('***') })
  assert.equal(redacted.includes(secret), false)
  assert.match(redacted, /\*\*\*/)
})

check('classifySddChangeSet：任意位置的 checklists/ 目录段或 checklist* 文件都违规（含 SDD 关闭）', () => {
  const guarded = [
    'checklists/requirements.md',
    'docs/checklists/x.md',
    'checklist-root.md',
    'src/checklist-helper.js',
    'specs/002-other/checklists/requirements.md',
    'specs/001-existing/checklists/requirements.md',
    'specs/001-existing/Checklist-Notes.md',
    'specs/001-existing/deep/checklists/a.txt',
  ]
  for (const enabled of [true, false]) {
    for (const file of guarded) {
      const result = classifySddChangeSet({
        enabled,
        targets: [{ path: 'specs/001-existing', action: 'modify' }],
        changes: [{ file, status: 'A' }],
      })
      assert.equal(
        result.violations.some((item) => item.rule === 'checklist' && item.file === file),
        true,
        `enabled=${enabled} 应拦截 checklist 路径：${file}`,
      )
      assert.equal(result.sddFiles.includes(file), false, `不得允许 checklist 路径：${file}`)
    }
  }
  // 非 checklist 的非 SDD 路径仍不归 SDD 分类（继续走 001 forbidden/deviation）。
  for (const file of ['src/app.js', 'docs/guide.md', 'test/x.mjs']) {
    const result = classifySddChangeSet({
      enabled: true,
      targets: [{ path: 'specs/001-existing', action: 'modify' }],
      changes: [{ file, status: 'M' }],
    })
    assert.deepEqual(result.violations, [], `${file} 不应归 SDD 分类`)
  }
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
