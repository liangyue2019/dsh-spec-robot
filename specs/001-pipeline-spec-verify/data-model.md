# Data Model: 修复流水线的结构化规格与独立验证

**Feature**: `001-pipeline-spec-verify` | **Date**: 2026-12-24 | **Plan**: [plan.md](./plan.md)

所有新数据都存放在既有 `Issue.pipeline`（`issues.json`）中，**只新增可选字段**，不迁移旧记录。读取侧必须把新字段当作可能缺失；写入侧只在对应阶段写。字段名与 `src/client/types.ts`、`pipelineModel.js` 的校验输出保持一致。

类型记号：`?` = 旧记录可能没有；所有字符串为 trim 后值；所有时间为 `Date.now()` 毫秒时间戳；`schemaVersion` 当前恒为 `1`。

## 1. 实体总览

```text
Issue
 └─ pipeline: IssuePipeline (既有)
      ├─ analysisId: string                 当前分析代次
      ├─ spec: AnalysisSpec                 一次分析产出的小型规格
      ├─ plan: AnalysisPlan                 一次分析产出的评估/计划
      ├─ fixReport: FixReport               已完成修复的逐条实现说明 + 真实改动
      ├─ fixReportDraft: FixReportDraft     修复会话经工具写入的草稿（收尾前）
      ├─ verification: VerificationResult   插件最终裁决结果
      ├─ verificationDraft: VerificationDraft 验证会话经工具写入的草稿
      ├─ publishApproval: PublishApproval   部分验证的人工确认凭据
      ├─ analysisAgentId / fixAgentId / verifyAgentId: string
      └─ verifyStartedAt / verifySessionId  验证会话信息
```

关系：
- `spec`、`plan` 与 `pipeline.analysisId` 一一对应；两者都带 `analysisId`，不一致即视为不存在。
- `fixReport.fixCommit` = `pipeline.fixCommit`；`fixReport.analysisId` = `pipeline.analysisId`。
- `verification.fixCommit`、`verification.analysisId` 必须同时等于 pipeline 当前值才算有效（`verificationIsCurrent`）。
- `publishApproval.analysisId`、`publishApproval.fixCommit` 必须与当前一致；新的 `startFix`/重新分析会清空它。
- 旧字段（`summary`、`files`、`steps`、`fixSummary`、`fixFiles`、`fixCommit`、`prUrl`、`prNumber`、`prState`…）原样保留，仍被面板和 PR 正文使用。

## 2. 新增类型（与 `src/client/types.ts` 对齐）

### 2.1 AnalysisSpec（小型规格）

```ts
export interface AcceptanceCriterion {
  /** 稳定标识，格式 AC-<正整数>，如 AC-1；一次分析内唯一。 */
  id: string
  /** 可逐条核对的文本。 */
  text: string
  /** automated=自动测试；manual=人工检查。 */
  verifyBy: 'automated' | 'manual'
}

export interface AnalysisSpec {
  schemaVersion: 1
  analysisId: string
  repo: string          // 分析时的 config.autoFix.repoUrl 快照
  baseRef: string       // 分析时的 pipeline.ref（tag 名或短提交）
  baseSha: string       // 分析时的完整基准提交
  createdAt: number
  desiredBehavior: string
  acceptanceCriteria: AcceptanceCriterion[]
  nonGoals: string[]
  assumptions: string[]
  openQuestions: string[]   // 可为空；非空时面板必须醒目展示
}
```

### 2.2 AnalysisPlan（评估/计划）

```ts
export interface CodeEvidence {
  file: string
  line?: number
  note?: string
}

export interface VerificationPlanItem {
  acId: string      // 必须指向 spec.acceptanceCriteria 中的 id
  how: string
}

export interface AnalysisPlan {
  schemaVersion: 1
  analysisId: string
  createdAt: number
  rootCause: string
  codeEvidence: CodeEvidence[]
  changeScope: string[]             // 文件路径 / 目录前缀 / * 与 ** glob（匹配时归一化为 posix）
  verificationPlan: VerificationPlanItem[]
  risks: string[]
}
```

### 2.3 FixReport（修复实现说明）

```ts
export interface FixImplementation {
  acId: string
  implementation: string   // 该 AC 对应的实现说明（不是验证结论）
  evidence?: string        // 可选：测试/文件/命令等实现证据
}

export interface FixReport {
  schemaVersion: 1
  analysisId: string
  fixCommit: string
  recordedAt: number
  implementations: FixImplementation[]   // 必须恰好覆盖 spec 的每条 AC
  files: string[]                        // 插件用 git 计算的真实改动文件
  deviations: string[]                   // files 中不匹配 plan.changeScope 的偏差
}
```

草稿（仅收尾前存在）：

```ts
export interface FixReportDraft {
  implementations: FixImplementation[]
  recordedAt: number
}
```

`pipeline.fixReportDraft` 由工具 `action=fix_report` 写入；`watchFixSession` 收尾校验通过后写入 `pipeline.fixReport` 并删除草稿（或保留到下次 `startFix` 清空均可，但必须不参与展示/门禁）。`pipeline.fixSummary` 仍是助手最后文本（截断 6000），不是结构化报告的替代。

### 2.4 TestRun（测试命令执行记录）

```ts
export interface TestRun {
  configured: boolean
  ran: boolean
  command: string                      // 实际执行的命令（管理员配置原文）；未配置为 ''
  status: 'passed' | 'failed' | 'timed_out' | 'error' | 'not_configured' | 'not_run'
  exitCode: number | null
  signal: string | null
  timedOut: boolean
  durationMs: number
  outputSummary: string                // 截断后摘要，≤16 KiB；已对已知 secret 擦除
  outputTruncated: boolean
  commit: string                       // 必须等于 fixCommit
  note?: string                        // 如 '未运行测试命令'
}
```

生成规则：
- 未配置：`{configured:false, ran:false, command:'', status:'not_configured', exitCode:null, signal:null, timedOut:false, durationMs:0, outputSummary:'', outputTruncated:false, commit:fixCommit, note:'未运行测试命令'}`。
- 执行：`status='passed'` ⇔ `exitCode===0 && !timedOut && signal===null`；超时→`timed_out`；被信号终止或 `exitCode===null`→`failed`（带 `signal`）；`spawn` 抛错/启动失败→`error`。
- 验证因中断没跑到测试：`status:'not_run'`, `ran:false`, `command` 为当时配置值或 `''`。

### 2.5 VerificationResult（验证结果）

```ts
export type VerificationVerdict = 'verified' | 'partial' | 'failed'
export type CriterionStatus = 'pass' | 'fail' | 'unverified'

export interface VerificationCriterion {
  id: string                              // 对应 spec AC 的 id
  status: CriterionStatus
  evidence: string
}

export interface VerificationResult {
  schemaVersion: 1
  analysisId: string
  fixCommit: string
  sessionId: string | null                // 验证会话 id；创建失败时为 null
  verdict: VerificationVerdict            // 仅插件 computeVerdict 写
  criteria: VerificationCriterion[]       // 必须恰好覆盖每条 AC
  testRun: TestRun
  reason?: string                         // 失败时的可读原因（含阶段）
  startedAt: number
  finishedAt: number
  timedOut?: boolean                      // 验证会话等待超时
  workspaceUnchanged?: boolean            // 复检：HEAD 与 status 是否等于测试后基线
  workspaceViolations?: string[]          // 被改动的文件/HEAD 变化描述（如有）
  notes?: string
}
```

草稿：

```ts
export interface VerificationDraft {
  criteria: VerificationCriterion[]
  notes?: string
  recordedAt: number
}
```

`pipeline.verificationDraft` 由 `action=verify_report` 写入；它**没有 verdict/status 字段**。`finishVerification` 校验后写 `pipeline.verification`。面板只应以 `pipeline.verification` 为准，不展示 draft。

### 2.6 PublishApproval

```ts
export interface PublishApproval {
  analysisId: string
  fixCommit: string
  confirmedAt: number
}
```

部分验证的人工确认凭据。用户通过面板点击「确认并发布」→ `/qq-bot/publish {id, confirm:true}` → 门通过后写入（或在确认的发布尝试开始时写）。`verified` 自动发布不需要、也不写 approval。新的 `startFix` 或重新分析清空。

### 2.7 IssuePipeline 新增可选字段

```ts
export interface IssuePipeline {
  status: PipelineStatus  // 见 §4
  // …既有字段省略（保持不变）…
  analysisId?: string
  spec?: AnalysisSpec
  plan?: AnalysisPlan
  fixReport?: FixReport
  fixReportDraft?: FixReportDraft
  verification?: VerificationResult
  verificationDraft?: VerificationDraft
  publishApproval?: PublishApproval
  analysisAgentId?: string
  fixAgentId?: string
  verifyAgentId?: string
  verifyStartedAt?: number
  verifySessionId?: string
}
```

`PipelineStatus` 在旧集合上追加：`'verifying' | 'verified' | 'verify_partial' | 'verify_failed'`。旧集合 `'preparing' | 'analyzing' | 'analyzed' | 'fixing' | 'fixed' | 'pr_ready' | 'fix_failed' | 'failed'` 语义不变。

## 3. 校验规则（`pipelineModel.js`）

所有校验函数返回 `{ ok: boolean, value?: 规范化值, errors: string[] }`。错误为可读中文，工具原样返回给会话；会话据此可修正后重试。未知字段忽略，不落库。所有数组/字符串在通过后按上限截断（超上限视为错误而不是静默裁剪）。

### 3.1 `validateSpec(raw)`（插件注入 `analysisId/repo/baseRef/baseSha/createdAt`，不信任模型给的值）

| 字段 | 规则 |
| --- | --- |
| `desiredBehavior` | 必填，trim 后非空，≤4000 字符 |
| `acceptanceCriteria` | 必填，数组 1..30 条；每项 `id` 匹配 `/^AC-[1-9]\d{0,2}$/` 且唯一；`text` trim 非空 ≤1000；`verifyBy` ∈ `automated`/`manual` |
| `nonGoals` | 数组（缺省→`[]`），≤20 项，每项非空 ≤500 |
| `assumptions` | 同 `nonGoals` |
| `openQuestions` | 同 `nonGoals`；可为空数组 |
| 其他 | 忽略未知字段；`schemaVersion` 固定为 1；`analysisId/repo/baseRef/baseSha/createdAt` 由插件填 |

### 3.2 `validatePlan(raw, spec)`

| 字段 | 规则 |
| --- | --- |
| `rootCause` | 必填非空 ≤4000 |
| `codeEvidence` | 1..30 项；`file` 非空 ≤500；`line` 可选正整数 ≤1e9；`note` 可选 ≤500 |
| `changeScope` | 1..50 项；每项非空 ≤300；归一化 `\`→`/`、去前导 `./`；拒绝含 `..` 段或绝对路径；允许末尾 `/**`、`*` |
| `verificationPlan` | 1..60 项；`{acId, how}`；每个 `acId` 必须存在于 `spec.acceptanceCriteria`，且**每条 AC 至少出现一次**；`how` 非空 ≤1000；不允许未知 acId |
| `risks` | 数组（缺省→`[]`），≤20 项，每项非空 ≤500 |

### 3.3 `validateFixReportDraft(raw, spec)`

- `implementations` 1..30 项；每条的 `acId` 必须存在于 spec，且**每条 AC 恰好一条**（漏、重复、未知均不合法）。
- `implementation` trim 非空 ≤4000；`evidence` 可选 ≤2000。
- 草稿可被会话重复写入（同一 `fixing` 期间后者覆盖前者），收尾时以最新草稿为准。

### 3.4 `validateVerificationReport(raw, spec)`

- `criteria` 是数组；每条 AC **恰好一条**，不能缺、不能多、不能重复、不能未知 id。
- `status` ∈ `pass`/`fail`/`unverified`；`evidence` trim 非空 ≤2000（`unverified` 也必须有原因，如「没有配置测试命令」）。
- 不接受 `verdict`/`overall`/`status` 等总体结论字段（存在也忽略）。
- 不合法 → `finishVerification` 判 `verdict='failed'`，`reason='验证报告不合法：…'`。

### 3.5 偏差与禁止文件

`diffDeviations(files, changeScope)`：
- 文件路径归一化为 posix（`\`→`/`），去前导 `./`；`changeScope` 同样归一化。
- 匹配规则：精确相等；或 scope 以 `/` 结尾/无通配符且是目录前缀时匹配该目录下所有文件；`*` 匹配单段路径（不含 `/`）；`**` 匹配任意段（含 `/`）。`changeScope` 里 `src/client`（无末尾 `/`、无通配符）视为目录前缀 `src/client/**` 以兼容「模块」写法。
- 返回 `files` 中所有未被任一 scope 匹配的路径（排序、去重）。
- 偏差仅标记，不失败（US2-2、US3-7）；验证会话与 PR 正文能看到。

`forbiddenFixPaths(files)`（命中即 `fix_failed`）：
- CI：`.github/workflows/**`、`.github/actions/**`、`.gitlab-ci.yml`、`.circleci/**`、`azure-pipelines.yml`、`Jenkinsfile`
- 锁文件：`pnpm-lock.yaml`、`package-lock.json`、`yarn.lock`、`bun.lock`、`bun.lockb`、`Cargo.lock`、`poetry.lock`
- 密钥类：`.env`、`.env.*`（`.env.example` 除外？本版一律禁止修改，保持简单）、`*.pem`、`*.key`、`*.p12`

### 3.6 `computeVerdict` 判定顺序

```
if 任意 criteria.status === 'fail'                 → 'failed'
if testRun.configured && testRun.status !== 'passed' → 'failed'   // 非零/信号/超时/error
if 任意 criteria.status === 'unverified'            → 'partial'
if !testRun.configured                              → 'partial'  // 未配置，最高部分验证
if 全部 criteria.status === 'pass' && testRun.status === 'passed' → 'verified'
否则 → 'failed'  // 防御：非法输入不应走到这里
```

### 3.7 状态守卫（纯函数）

```ts
// 只有同步通过时才开始分析；已发布（任何 prUrl/prNumber/publishedAt/pr_ready）不得重分析。
canStartAnalysis(p): boolean
  // p 不存在 → true
  // p.status ∈ preparing/analyzing/fixing/verifying → false
  // p.prNumber || p.prUrl || p.publishedAt || p.status==='pr_ready' → false
  // 其余 → true

// 修复需要当前代次且已校验的 spec+plan。
canStartFix(p): boolean
  hasValidAnalysis = p.analysisId && p.spec?.analysisId===p.analysisId
                    && p.plan?.analysisId===p.analysisId
                    && p.spec.acceptanceCriteria.length > 0
  status ∈ analyzed | fix_failed | verify_failed → hasValidAnalysis
  status === 'fixed' → hasValidAnalysis && !verificationIsCurrent(p)   // 旧 fixed 补救
  其余 → false

verificationIsCurrent(p): boolean
  p.verification && p.verification.analysisId===p.analysisId
   && p.verification.fixCommit===p.fixCommit
   && ['verified','partial','failed'].includes(p.verification.verdict)
```

## 4. 状态机

### 4.1 状态值

| 状态 | 含义 | 允许的下一步（仅列新流程） |
| --- | --- | --- |
| `preparing` | 分析准备（既有） | `analyzing` / `failed` |
| `analyzing` | 分析会话运行中（既有） | `analyzed`（结构化 report 校验通过）/ `failed` |
| `analyzed` | 有有效 spec+plan（既有状态名，新语义要求新字段） | `fixing`（`startFix`）/ `preparing`（重分析） |
| `failed` | 分析失败（既有） | `preparing`（重分析） |
| `fixing` | 修复会话运行中（既有） | `verifying`（收尾成功）/ `fix_failed` |
| `fix_failed` | 修复失败（既有） | `fixing`（重试）/ `preparing`（重分析） |
| `verifying` | 独立验证进行中（**新**） | `verified` / `verify_partial` / `verify_failed` |
| `verified` | 验证通过，已触发或将重试发布（**新**） | `pr_ready`（发布成功）；保持 `verified`（发布失败 + error）；`preparing`（未发布时可重分析） |
| `verify_partial` | 部分验证，待人工确认发布（**新**） | `pr_ready`（确认后发布成功）；保持 `verify_partial`（失败 + error）；`preparing`（未发布时可重分析） |
| `verify_failed` | 验证失败或无效（**新**） | `fixing`（重试，复用 spec/plan）/ `preparing`（重分析） |
| `pr_ready` | 已推送并生成 compare 链接或 PR（既有终态） | 仅既有 `syncPrStates` 更新 `prState`/issue 状态，不改 pipeline.status |
| `fixed` | **仅旧记录**「已修复待推送」 | `preparing`（重分析）；若有 spec/plan 且无有效 verification → `fixing`；**不允许发布**（`publishGate` 拒绝） |

### 4.2 迁移与副作用（与 plan 表格一致，实现以本表为准）

| 迁移 | 触发 | 写入/清理 |
| --- | --- | --- |
| any → `preparing` | `startAnalysis` 通过守卫；工作区（若存在）必须干净 | 整条 pipeline **替换为新对象** `{status:'preparing', analysisId: uuid, startedAt}`；旧 spec/plan/fix/verification/publishApproval 全部作废。复用旧 worktree 时先 detach/reset 到 baseSha 并删除本地未发布的 `fix/issue-<id>` 分支 |
| `preparing` → `analyzing` | 同步仓库、解析版本、worktree、创建会话、prompt 成功 | 写 `ref/refKind/baseBranch/baseSha/worktree/sessionId/analysisAgentId/startedAt` |
| `analyzing` → `analyzed` | `action=report` 带合法 spec+plan，调用者是当前分析会话（`analysisAgentId` 匹配；未记录时兼容） | 写 `spec`、`plan`、`summary`、`files`、`steps`、`finishedAt`、清 `error`；issue 若 `open` → `doing` |
| `analyzing` → `failed` | 启动异常；或 `whenIdle` 时仍 `analyzing`（没给出有效结构化报告） | `error` 可读原因、`finishedAt`；不写 spec/plan；不改 issue 状态 |
| `analyzed`/`fix_failed`/`verify_failed`/旧 `fixed`（有 spec/plan 且非有效 verification）→ `fixing` | `startFix`：`canStartFix` 通过；`spec.repo === config.autoFix.repoUrl`；`spec.baseSha === pipeline.baseSha`（若存在）；worktree 干净 | 保留 `analysisId/spec/plan`；清空 `fixReport/fixReportDraft/verification/verificationDraft/publishApproval/verifyStartedAt/verifySessionId/verifyAgentId`；写 `fixStartedAt`、`fixBranch='fix/issue-<id>'`；旧 `fixed` 从 `baseSha` 重建分支（`switch -C` 或 reset） |
| `fixing` → `verifying` | `watchFixSession`：有代码改动（`files.length>0 && head!==baseSha`）；`fixReportDraft` 合法；`forbiddenFixPaths(files).length===0`；若开始前已有旧 `verification`，则 `head !== 旧 fixCommit`（否则 `fix_failed`「没有产生新的修复提交」） | 插件 `git add -A` + commit（身份 `-c user.name=qq-bot`，同现有）；写 `fixCommit/fixCommitShort/fixFiles/fixSummary/fixReport{analysisId,fixCommit,files,deviations,implementations}`、`error: undefined`；删除 draft；随后异步 `runVerification(issueId, {analysisId, fixCommit})` |
| `fixing` → `fix_failed` | 无改动；报告缺失/非法；禁止文件；git/其他异常 | 写 `fixFinishedAt`、`fixSummary`、`fixCommit`（若有提交）与可读 `error`。禁止文件：`reset --hard baseSha` 丢弃本次提交并记录原因；缺报告/无改动：按现有保留提交信息，供再次修复 |
| `verifying` → `verified` / `verify_partial` / `verify_failed` | `finishVerification` 完成：校验报告、计算 verdict、复检工作区 | 写 `verification`（含 criteria/testRun/verdict/reason…）、`error`（failed 时 reason，否则清空）；`verificationDraft` 清除；status 设为映射值；`verified` 时随后调用 `publishFix(id)`（不传 confirm）；其余不发布 |
| `verified` / `verify_partial` → `pr_ready` | `publishFix` 门通过且 push + link/PR 成功 | 写 `prUrl/prNumber/publishedAt`，清 `error`；issue `done` 外 → `review` |
| `verified` / `verify_partial` → 同状态 | push/API/凭据失败 | 保留状态与 verification；写 `error`（可读）；`fixFinishedAt` 不再改（或写 `publishErrorAt`，实现可选但需不覆盖验证） |
| `verifying`（启动恢复）→ `verify_failed` | `apply()` 启动执行 `recoverInterruptedVerifications()` | 写 `verification`：`verdict:'failed'`、`reason:'验证会话中断（插件重载或进程退出）'`、`criteria` 全 `unverified`（evidence 同上）、`testRun` 用 `not_run`/配置值构造、`startedAt` 用原 `verifyStartedAt`、`finishedAt: now`、`sessionId: verifySessionId ?? null`、`timedOut:false`；status → `verify_failed` |

### 4.3 不变量

1. `status === 'analyzed'` ⇒ 存在 `spec`、`plan` 且其 `analysisId === pipeline.analysisId`，`spec.acceptanceCriteria.length ≥ 1`（旧记录除外：升级前已 `analyzed` 但没有新字段，读取时按「无有效规格」处理，不能修复）。
2. `status === 'verified' | 'verify_partial' | 'verify_failed'` ⇒ 存在 `verification` 且 `verification.fixCommit === pipeline.fixCommit`、其 `analysisId === pipeline.analysisId`。
3. `status === 'pr_ready'` ⇒ 存在 `prUrl`；不要求 `verification`（旧记录），但新流程产生的一定有 `verification.verdict='verified'` 或 `partial` + approval。
4. `pipeline.verification` 只能由 `finishVerification` 写；`verdict` 只能由 `computeVerdict` 计算。`qq_issue_pipeline` 的任何 action 都不写 `verification` 终态。
5. 任何新状态/字段缺失时，客户端渲染与 Host 门禁都不得抛错：没有 `verification` 的 `fixed` 视为未验证；没有 `spec/plan` 的 `analyzed` 视为需要重新分析。
6. 同一 `fixCommit` 同时最多一个进行中的验证会话（状态 `verifying` + 内存去重）；重复触发返回进行中，不新建第二个。
7. 当 `pipeline.fixCommit` 改变（新一轮修复）或 `analysisId` 改变（重新分析）时，任何旧 `verification`/`publishApproval` 都不再满足 `verificationIsCurrent`，必须被拒绝或被清理。

## 5. 示例：一条完成验证的 `pipeline`（节选，仅新字段 + 关键旧字段）

```jsonc
{
  "status": "pr_ready",
  "analysisId": "0c8a4a5e-2a2b-4d8c-9a0e-6b0f0d7e4c11",
  "spec": {
    "schemaVersion": 1,
    "analysisId": "0c8a4a5e-2a2b-4d8c-9a0e-6b0f0d7e4c11",
    "repo": "git@github.com:liangyue2019/agent-usage-statistics.git",
    "baseRef": "v0.1.0",
    "baseSha": "e1f2…",
    "createdAt": 1766500000000,
    "desiredBehavior": "看板在刷新页面后应保留上次选择的时间范围。",
    "acceptanceCriteria": [
      { "id": "AC-1", "text": "重新打开看板时时间范围保持上次选择。", "verifyBy": "automated" },
      { "id": "AC-2", "text": "首次打开仍使用默认时间范围。", "verifyBy": "automated" }
    ],
    "nonGoals": ["不改变后端 API 的查询参数"],
    "assumptions": ["使用 localStorage 持久化"],
    "openQuestions": []
  },
  "plan": {
    "schemaVersion": 1,
    "analysisId": "0c8a4a5e-2a2b-4d8c-9a0e-6b0f0d7e4c11",
    "createdAt": 1766500000000,
    "rootCause": "看板的 timeRange 状态只存在组件内存中，刷新后回到默认值。",
    "codeEvidence": [
      { "file": "src/client/Dashboard.tsx", "line": 42, "note": "useState 初始化写死默认范围" }
    ],
    "changeScope": ["src/client/Dashboard.tsx", "src/client/**"],
    "verificationPlan": [
      { "acId": "AC-1", "how": "运行 pnpm test 中的持久化用例" },
      { "acId": "AC-2", "how": "运行 pnpm test 中的默认值用例" }
    ],
    "risks": ["localStorage 不可用时需回退默认值"]
  },
  "fixReport": {
    "schemaVersion": 1,
    "analysisId": "0c8a4a5e-2a2b-4d8c-9a0e-6b0f0d7e4c11",
    "fixCommit": "9a3c…",
    "recordedAt": 1766500100000,
    "implementations": [
      { "acId": "AC-1", "implementation": "timeRange 从 localStorage 读取并写回。", "evidence": "Dashboard.tsx:42" },
      { "acId": "AC-2", "implementation": "无存储值时使用默认范围。", "evidence": "Dashboard.tsx:46" }
    ],
    "files": ["src/client/Dashboard.tsx"],
    "deviations": []
  },
  "verification": {
    "schemaVersion": 1,
    "analysisId": "0c8a4a5e-2a2b-4d8c-9a0e-6b0f0d7e4c11",
    "fixCommit": "9a3c…",
    "sessionId": "b5e1…",
    "verdict": "verified",
    "criteria": [
      { "id": "AC-1", "status": "pass", "evidence": "Dashboard.tsx:42 读取 localStorage；pnpm test 用例「restore last range」通过" },
      { "id": "AC-2", "status": "pass", "evidence": "Dashboard.tsx:46 默认值路径；pnpm test 用例「default range」通过" }
    ],
    "testRun": {
      "configured": true, "ran": true, "command": "pnpm test",
      "status": "passed", "exitCode": 0, "signal": null, "timedOut": false,
      "durationMs": 4210, "outputSummary": "Test Files 3 passed ...", "outputTruncated": false,
      "commit": "9a3c…"
    },
    "startedAt": 1766500101000,
    "finishedAt": 1766500150000,
    "workspaceUnchanged": true
  },
  "fixBranch": "fix/issue-5",
  "fixCommit": "9a3c…",
  "fixFiles": ["src/client/Dashboard.tsx"],
  "prUrl": "https://github.com/…/pull/2",
  "prNumber": 2,
  "publishedAt": 1766500151000
}
```

## 6. 兼容矩阵（旧数据读取行为）

| 旧记录 | 面板 | `startAnalysis` | `startFix` | `publishFix` |
| --- | --- | --- | --- | --- |
| 无 pipeline | 不展示流水线区块 | 允许 | 拒绝（无分析） | 拒绝（无 fixBranch/fixCommit） |
| `analyzed` 无 `spec/plan` | 旧摘要/files/steps 正常 | 允许（重新分析） | **拒绝**：缺少结构化规格与计划，请重新分析 | 拒绝 |
| `fix_failed` 无 `spec/plan` | 同上 | 允许 | 拒绝同左 | 拒绝 |
| `fixed` 无 `verification`（旧） | 显示旧标签/旧 fix 字段；不显示「提交 PR」按钮（`panelActions`） | 允许（未发布） | 若有 spec/plan 且无有效 verification 允许（先重置到 baseSha）；否则拒绝 | **拒绝**（缺有效验证；FR-024） |
| `pr_ready` 有 `prUrl`/`prNumber` | 展示旧 PR 链接；无新验证区块不报错 | 拒绝（已发布） | 拒绝 | 幂等返回既有链接（早于验证门） |
| 有 `prNumber && prUrl` 但状态 halted 的其他旧记录 | 正常 | 拒绝（有 prUrl） | 拒绝（状态不允许） | 幂等返回既有 PR |
| 旧 `fixSummary/fixFiles` 等被新流程覆盖 | 新流程照常；旧字段随 pipeline 替换清除 | — | — | — |
