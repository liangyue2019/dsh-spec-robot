# Data Model: 目标仓库 Spec Kit 文档兼容

**Feature**: 002-sdd-doc-sync | **Date**: 2026-12-24 | **Spec**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md)

所有新数据都是 `$DSH_HOME/pm-bot/issues.json` 中 issue 的 `pipeline` 对象的**可选**字段（类型定义同步到 `src/client/types.ts`），不新建存储、不迁移旧记录。带 `analysisId`/`fixCommit` 的字段只在代次匹配时有效。

## 1. 实体与形状

### 1.1 `SddContext` → `pipeline.sdd`（分析开始时由插件写入，之后只读）

```ts
interface SddContext {
  schemaVersion: 1
  analysisId: string        // 与 pipeline.analysisId 相同
  mode: 'auto' | 'off' | 'on' // 解析自 autoFix.sddMode（默认 auto）；这次分析用的模式
  enabled: boolean          // off→false；auto→存在 .specify/ 目录；on→true
  hasSpecify: boolean       // 基准 worktree 里 .specify/ 是否为目录；off 时不探测固定 false
  baseSha: string           // 检测所依据的提交（= pipeline.baseSha）
  detectedAt: number
}
```

- 产生：`detectSddContext(worktree, mode, baseSha, analysisId)`，在 `startAnalysis` 重置 worktree 到 `baseSha` 后、创建分析会话前。
- `mode=off` 不读 `.specify`/`specs`；`enabled=false` 时 `hasSpecify=false`（避免探测）。
- 写入时机：`onReady` 里把 `status` 置 `analyzing` 的同一次 `patchIssue`（`index.js:2207-2220` 附近）。
- 失效：`analysisId` 或 `baseSha` 与当前 pipeline 不符 → 视为旧上下文，`startFix` 拒绝并要求重新分析；`startAnalysis` 整条替换 pipeline 即清除。
- `startFix` 不按当前 `autoFix.sddMode` 重算（设置变更只影响下次分析）。

### 1.2 `FeatureTarget`

```ts
interface FeatureTarget {
  path: string     // 仓库相对：specs/<3+位数字>-<slug>，例 specs/001-usage-dashboard
  action: 'modify' | 'create'
}
```

### 1.3 `AnalysisBrief` → `pipeline.brief`（report 校验通过后由插件写入）

```ts
interface AnalysisBrief {
  schemaVersion: 1
  analysisId: string
  analysis: string          // 分析结果简述（1..1000 字符）
  direction: string         // 修复/优化方向简述（1..1000 字符）
  featurePaths: FeatureTarget[] // 已确定的写入目标：SDD 开时 1..8 条，关时 0 条
  candidates: string[]      // 可选（缺省 []）：未决候选路径，仅展示，最多 5 条
  recordedAt: number
}
```

- 模型提交的 raw `brief` 只需 `{analysis, direction, featurePaths, candidates?}`；`schemaVersion/analysisId/recordedAt` 由插件在写回时补上，不信任模型给的值（已有同名字段会被忽略/覆盖）。
- 详细内容仍是 `pipeline.spec`、`pipeline.plan`、`pipeline.summary`、`pipeline.files`、`pipeline.steps`；`brief` 只放简述，不复制 spec/plan。
- `summary` 继续是自由文本（可放更长的分析摘要）；`files`/`steps` 照旧。`brief` 缺失但 `summary` 存在的旧记录 → 详情可读、不可修复。
- 示例（SDD 开启、修改一个已有 feature 加新建一个）：

```json
{
  "analysis": "错误码 INVALID_ARGUMENT 目前被归为 other，导致失败分类不准。",
  "direction": "归类到参数校验类并补测试；同步更新 001 的验收标准，新增 003 规格。",
  "featurePaths": [
    { "path": "specs/001-usage-dashboard", "action": "modify" },
    { "path": "specs/003-invalid-argument-classification", "action": "create" }
  ],
  "candidates": []
}
```

## 2. AnalysisBrief 校验规则（`pipelineModel.validateBrief`）

入参 `raw` 与 `{ sddEnabled: boolean }`；返回 `{ ok, value?, errors: string[] }`（与 `validateSpec`/`validatePlan` 同风格，中文可读错误，全部列出而非只报第一个）。

| 规则 | 内容 |
| --- | --- |
| 对象 | `brief` 必须是普通对象（非数组/null） |
| `analysis` / `direction` | 必填字符串；trim 后非空；≤1000 字符；非字符串/空 → 错误 |
| `featurePaths` | 必须是数组（缺省不视为空数组——缺字段报错）；≤8 项；每项普通对象 |
| 每项 `path` | trim 后：拒绝空、绝对路径（`/` 开头、`X:` 盘符）、含 `\`、任何 `.`/`..`/空段、结尾 `/`、含空白/控制字符/`:`；匹配 `^specs/[0-9]{3,}-[a-z0-9]+(?:-[a-z0-9]+)*$`；整条 ≤120 字符；slug 部分 ≤60 字符 |
| 每项 `action` | 必须是 `modify` 或 `create` |
| 重复 | 同 brief 内 path 按小写比较重复 → 错误（不静默去重） |
| `candidates` | 可选（缺省 `[]`）；必须是数组 ≤5；每项是字符串且通过同样的 path 语法；不得与 featurePaths 中任何 path 重复（大小写不敏感）；不得自身重复 |
| SDD 开 | `featurePaths.length >= 1`，否则错误「已启用 SDD 但未给出 feature 路径」 |
| SDD 关 | `featurePaths.length === 0` 且 `candidates.length === 0`，否则错误「未启用 SDD 时不应给出 feature 路径」 |
| 插件字段 | 忽略 raw 的 `schemaVersion/analysisId/recordedAt` 并用插件值覆盖 |

**路径在基准树的校验**（Host, async, git；不在纯函数里）：`baseSha = pipeline.sdd.baseSha`（必须 = `pipeline.baseSha`；commit 对象由 git 解析）：

| action | 检查 | 通过条件 | 错误示例 |
| --- | --- | --- | --- |
| `modify` | `git cat-file -e <baseSha>:<path>/spec.md` | exit 0 | `modify 目标 specs/001-x 在基准版本中缺少 spec.md` |
| `create` | `git cat-file -e <baseSha>:<path>` | 必须非 0（tree/blob 都不存在） | `create 目标 specs/001-x 在基准版本中已存在` |

- 在 `report` 与 `startFix` 两处都执行；任一 path 失败 → 整份无效（不部分接受）。
- 路径必须来自校验后的存储状态；`POST /qq-bot/fix` 请求体不携带/不接受路径。

## 3. 修复授权与结果

### 3.1 `SddFixGrant` → `pipeline.sddFix`（进入 `fixing` 时写入，重试覆盖同值）

```ts
interface SddFixGrant {
  schemaVersion: 1
  analysisId: string
  baseSha: string
  targets: FeatureTarget[]   // = 校验通过的 brief.featurePaths
  startedAt: number
}
```

- 仅当 `sdd.enabled === true` 且 brief 通过 D3/D4 校验后写入；`sdd.enabled === false` 时不写（`pipeline.sddFix` 为 `undefined`），不会授权任何 SDD 写入。
- 重试规则：`create` 目标在当前 HEAD 已存在时，只有 `pipeline.sddFix` 存在、`analysisId/baseSha` 匹配且 `targets` 含该 path 才允许继续；否则 `startFix` 拒绝。
- `startFix` 每次（含重试）重新校验并重建；`startAnalysis` 整条替换 pipeline 时清除。

### 3.2 `SddChanges` → `pipeline.sddChanges`（修复收尾校验通过后写入）

```ts
interface SddChangeFeature {
  path: string
  action: 'modify' | 'create'
  files: string[]     // 该 feature 下允许的被改动/新建 SDD 文档（仓库相对，排序）
  created: string[]   // 其中 git status 为 A 的文件
}
interface SddChanges {
  schemaVersion: 1
  analysisId: string
  fixCommit: string   // = pipeline.fixCommit
  features: SddChangeFeature[]
  recordedAt: number
}
```

- `files` 只包含白名单允许的 `.md` 文档（见 §5），至少包含该目标需要的 `spec.md/plan.md/tasks.md`；不参与 `deviations`。
- 只在 `analysisId` 与 `fixCommit` 都与当前 pipeline 匹配时用于面板、PR 正文与发布门；`startFix` 新一轮清空；`startAnalysis` 整条替换清空。
- 同一修复提交里代码/测试仍记在 `fixFiles`/`fixReport.files`（全部改动文件，含 SDD 文档）。

### 3.3 `SddViolation` → `pipeline.sddViolations?`（最近一次失败原因，展示用）

```ts
interface SddViolation {
  file?: string     // 相关文件；必需文档缺失时可为目标路径
  rule: string      // 稳定短标识，如 'protected-path' | 'outside-feature' | 'checklist' | 'deleted-doc' | 'missing-required' | 'tasks-not-append' | 'history-removed' | 'sdd-disabled-write'
  reason: string    // 用户可读中文原因
}
```

- 违规时 `status='fix_failed'`，`error` 为汇总文本（含文件与原因），`fixFiles` 保留供诊断，`sddChanges` 清空，`fixCommit/fixCommitShort` 置 undefined，worktree `reset --hard baseSha` 并清理未跟踪的本次文件；不创建验证会话。
- `sddViolations` 可选字段；旧记录/成功路径可缺省。新一轮 `startFix` 清空。

### 3.4 `analysisWorkspaceCheck?`（可选，分析只读证明）

```ts
interface AnalysisWorkspaceCheck { head: string; clean: true; checkedAt: number }
```

`report` 通过后写 `{ head: pipeline.baseSha, clean: true, checkedAt: now }`；仅作审计/展示，不参与门禁（门禁已由 report 当次快照决定）。

## 4. State Transitions

不新增 `PipelineStatus` 值。沿用 001 状态机并标出 SDD 字段变化：

| 当前状态 | 事件 | 下一状态 | SDD 字段变化（新分析代次） |
| --- | --- | --- | --- |
| （任意可分析） | `startAnalysis` 整条替换 | `preparing` | `sdd/brief/sddFix/sddChanges/sddViolations` 清理（整条 pipeline 替换，`index.js:2182`） |
| `preparing` | worktree/base 就绪 + 分析会话创建、绑定 agent | `analyzing` | 写 `sdd`（`analysisId/baseSha/mode/enabled/hasSpecify`） |
| `analyzing` | `qq_issue_pipeline report`（绑定 agent）：spec+plan+brief 合法、基准树路径合法、工作区只读快照通过 | `analyzed` | 写 `brief` + `analysisWorkspaceCheck`；保留 `sdd` |
| `analyzing` | report 校验失败（含只读快照不通过、路径非法） | 仍 `analyzing`（未 report）或 `failed`（快照违规） | 不写 brief；快照违规时恢复 worktree，`error` 说明，`failed` |
| `analyzing` | `fail` 或 idle 无有效 report | `failed` | 不写 brief |
| `analyzed` | `startFix`：状态/spec/plan/brief/sdd/基准树路径/重试授权全部通过 | `fixing` | 写 `sddFix`（targets），清 `sddChanges/sddViolations/fixReport/verification...`（2857-2876） |
| `analyzed`/`fix_failed`/`verify_failed` | `startFix` 缺 brief/sdd 或路径非法/代次不符 | 不变 | 拒绝，不建会话、不写文件 |
| `fixing` | 会话 idle：有提交、fix_report 合法、001 forbidden 通过、SDD 校验通过 | `verifying` | 写 `sddChanges`（绑定新 `fixCommit`）、`fixReport`（deviations 排除 SDD 文件） |
| `fixing` | SDD 违规/001 forbidden/缺报告/无改动等 | `fix_failed` | 违规：`reset --hard baseSha`，清 `sddChanges`/`fixCommit`，写 `sddViolations`；缺报告等沿用 001（可能保留 fixCommit，见 001） |
| `fix_failed`/`verify_failed` | 再次 `startFix` | `fixing` | 重建 `sddFix`（同 targets）；`create` 已存在按 §3.1 授权；清 `sddChanges/sddViolations` |
| `verifying` | 验证完成 | `verified`/`verify_partial`/`verify_failed` | `sddChanges` 保持不变（仍绑定 fixCommit） |
| `verified`/`verify_partial` | `publishFix` / 确认发布 | `pr_ready` | `publishGate` 校验 sddChanges（sdd.enabled 时）；成功后保留字段供展示/PR；不改文档 |
| 任意可发布 | `prNumber&&prUrl` 幂等早退 | 不变 | 不检查 SDD（保护旧 PR） |
| 任意 | `startAnalysis`（未发布且状态允许） | `preparing` | 旧 brief/sdd/结果全部作废（整条替换） |
| `pr_ready`/已发布 | `startAnalysis` | 拒绝 | — |

关键不变量：

1. `pipeline.brief` 的 `analysisId` 必须等于 `pipeline.analysisId`；不匹配即旧代，不可修复/展示为当前。
2. `pipeline.sdd` 存在且 `analysisId/baseSha` 匹配才可修复；`sdd.enabled=false` 时 brief.featurePaths 为空且任何 SDD 文件改动为违规。
3. `pipeline.sddChanges` 只在 `analysisId/fixCommit` 匹配时有效；`sddFix` 只在 `analysisId/baseSha` 匹配时授权。
4. `fixFiles`/`fixReport.files` 是 git 实况全集；`deviations` 只含其中超出 `plan.changeScope` 且非允许 SDD 文档的普通文件。
5. `sddChanges` 为空/失效不影响旧 001 记录的发布幂等，但会阻止 **sdd.enabled=true** 的新修复发布。

## 5. SDD 改动分类规则（纯函数；`pipelineModel.js`）

入参：`{ enabled, targets: FeatureTarget[], changes: { file: string; status: 'A'|'M'|'D'|'T'|... }[] }`；`file` 为仓库相对（`/` 分隔）。输出 `{ violations: SddViolation[], sddFiles: string[] }`（`sddFiles` 为归属目标的允许文档）。

| 文件/状态 | 结果 |
| --- | --- |
| 在目标 `specs/<feature>/` 下，`.md`，相对目标路径无 `checklists` 目录段，文件名不以 `checklist` 开头（忽略大小写），status `A`/`M`/`T` | 允许的 SDD 文档（`sddFiles`） |
| 任一 `.specify/` 下（任何状态，含 `memory/constitution.md`、`templates/**`、`scripts/**`） | 违规 `protected-path` |
| 任一其他 `specs/<其他 feature>/**`、`specs/` 根文件或 `specs` 下非目标路径 | 违规 `outside-feature` |
| 目标下 `checklists/**`、任何 `checklist*` 文件名 | 违规 `checklist` |
| 目标下非 `.md` 文件 | 违规 `outside-feature`（SDD 文档仅限 `.md`） |
| 基准中已存在的 `specs/**` 文档 status `D`（`--no-renames` 下重命名表现为 D+A） | 违规 `deleted-doc` |
| `enabled=false` 且任何 `specs/**` 或 `.specify/**` 改动 | 违规 `sdd-disabled-write` |
| 非 `specs/`、`.specify/` 文件 | 不归 SDD 分类；继续走 001 `forbiddenFixPaths`/`diffDeviations` |

**必需文档**（Host git 查询 HEAD）：对每个目标，`git cat-file -e HEAD:<path>/spec.md`、`/plan.md`、`/tasks.md` 必须全部成功；否则对应 `rule:'missing-required'`（modify 中基准缺失的 plan/tasks 本次创建后即满足；不得靠删除 spec 规避）。**历史保留**（Host 读 `git show`）：对基准已存在的允许 `.md`：`tasks.md` 用 `isAppendOnlyTasks(old, new)`（CRLF→LF，去尾空白后 `new === old || new.startsWith(old + '\n')`）；其他非空且基准的每个 Markdown 标题行 `/^#{1,6}\s/` 仍在新内容逐行出现。违反 → `tasks-not-append` / `history-removed`。

## 6. 配置字段

| 配置路径 | 类型/取值 | 默认 | 说明 |
| --- | --- | --- | --- |
| `autoFix.sddMode` | `'auto' \| 'off' \| 'on'` | `'auto'` | auto=.specify/ 存在才启用；off=关闭（不读不写不要求）；on=强制启用（不创建 .specify/） |

- Config schema（`index.js:158-193` 的 `autoFix` 内，已由外层 `.volatile()` 覆盖）；`resolveConfig`（737-755）只接受三值，否则 `'auto'`。
- 设置表单：`src/client/configModel.ts` 的 autofix tab 新增 select（选项 3 个）；`test/settings-model.mjs` 字段计数 `4/7/11 → 4/7/12`。
- 生效语义：volatile 即时生效，但每次分析开始才读取并快照（见 §1.1）。

## 7. 持久化示例（pipeline 片段，SDD 启用且修复成功）

```json
{
  "status": "verified",
  "analysisId": "a1b2…",
  "baseSha": "7a4e3be…",
  "worktree": "C:/Users/…/issue-7",
  "brief": {
    "schemaVersion": 1, "analysisId": "a1b2…",
    "analysis": "…", "direction": "…",
    "featurePaths": [{ "path": "specs/001-usage-dashboard", "action": "modify" }],
    "candidates": [], "recordedAt": 1790000000000
  },
  "sdd": { "schemaVersion": 1, "analysisId": "a1b2…", "mode": "auto", "enabled": true, "hasSpecify": true, "baseSha": "7a4e3be…", "detectedAt": 1790000000000 },
  "sddFix": { "schemaVersion": 1, "analysisId": "a1b2…", "baseSha": "7a4e3be…", "targets": [{ "path": "specs/001-usage-dashboard", "action": "modify" }], "startedAt": 1790000001000 },
  "sddChanges": {
    "schemaVersion": 1, "analysisId": "a1b2…", "fixCommit": "c0ffee…", "recordedAt": 1790000002000,
    "features": [{ "path": "specs/001-usage-dashboard", "action": "modify", "files": ["specs/001-usage-dashboard/spec.md", "specs/001-usage-dashboard/plan.md", "specs/001-usage-dashboard/tasks.md"], "created": [] }]
  },
  "fixFiles": ["specs/001-usage-dashboard/spec.md", "specs/001-usage-dashboard/plan.md", "specs/001-usage-dashboard/tasks.md", "client.js", "test/x.mjs"],
  "fixReport": { "…": "…", "deviations": [] }
}
```

旧 001 记录没有上述字段时，任何消费方（面板、PR 正文、`publishGate`）都按「无 SDD」分支运行，不抛错、不显示空小节。
