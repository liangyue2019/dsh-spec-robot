# Data Model: 问题卡牌分析区优化（简述 / 分析详情 / Spec 改动）

**Feature**: 003-card-analysis-layout | **Date**: 2026-12-25 | **Spec**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md)

所有数据仍属于 `$DSH_HOME/pm-bot/issues.json` 中 issue 的 `pipeline` 对象（类型同步到 `src/client/types.ts`）。003 **不新建集合、不迁移旧记录**：新报告写 `pipeline.brief` 的 v2 形状；旧 002 的 v1 形状原样保留并兼容读取/修复；旧 001 无 `brief` 行为不变。`pipeline.sdd` / `sddFix` / `sddChanges` / `sddViolations` 的形状与代次规则沿用 002。

## 1. 实体

### 1.1 `FeatureTarget`（不变）

```ts
interface FeatureTarget {
  path: string                    // 仓库相对：specs/<3+位数字>-<slug>，例 specs/001-existing
  action: 'modify' | 'create'
}
```

### 1.2 `AnalysisBriefV2` → `pipeline.brief`（003 起新报告的唯一形状）

```ts
interface AnalysisBriefV2 {
  schemaVersion: 2
  analysisId: string              // = pipeline.analysisId，插件写入
  summary: string                 // 卡牌简述；trim 后 1..300 个 Unicode code point
  featurePaths: FeatureTarget[]   // SDD 启用时 1..8 条；关闭时 []；校验规则同 002
  candidates: string[]            // 缺省 []；最多 5；仅展示、永不授权；与 002 同规则
  recordedAt: number              // 插件写入
}
```

- 模型在 `qq_issue_pipeline action=report` 提交的 raw 只需 `{ summary, featurePaths, candidates? }`；`schemaVersion`/`analysisId`/`recordedAt` 由插件补写，raw 中同名字段忽略。
- 详情的长分析文本仍是顶层 `pipeline.summary`（不是 `brief.summary`）；`files`/`steps`/`spec`/`plan` 位置与语义不变。
- 新报告**没有** `analysis`/`direction` 字段，不写入、不派生。

示例（SDD 开启，修改一个已有 feature、新建一个）：

```json
{
  "summary": "INVALID_ARGUMENT 被归到 other，导致参数错误统计偏低；归类到参数校验类。",
  "featurePaths": [
    { "path": "specs/001-usage-dashboard", "action": "modify" },
    { "path": "specs/003-invalid-argument-classification", "action": "create" }
  ],
  "candidates": []
}
```

落库为 `{ schemaVersion: 2, analysisId, summary, featurePaths, candidates: [], recordedAt }`。

### 1.3 `AnalysisBriefV1`（旧 002，只读兼容，不迁移）

```ts
interface AnalysisBriefV1 {
  schemaVersion: 1
  analysisId: string
  analysis: string                // 旧「分析结果」，trim 后 1..1000 UTF-16 码元
  direction: string               // 旧「方向」，同上
  featurePaths: FeatureTarget[]
  candidates: string[]
  recordedAt: number
}
```

- 只从已存记录读取，用于展示兼容简述与 `startFix` 兼容；**不**被新 `report` 接受，不会被 003 写入。
- 原记录逐字节保留（不迁移、不重写、不删旧字段）。

### 1.4 `AnalysisBrief`（`src/client/types.ts`）

```ts
interface AnalysisBrief {
  schemaVersion: 1 | 2
  analysisId: string
  summary?: string                // v2 必有；v1 无
  analysis?: string               // 仅 v1 旧记录
  direction?: string              // 仅 v1 旧记录
  featurePaths: FeatureTarget[]
  candidates: string[]
  recordedAt: number
}
```

- 用可选字段表达「读取时两种形状都可能」；所有客户端读取必须走 helper、不直接假定 `summary` 或 `analysis` 存在。
- `schemaVersion` 不是客户端门禁的判定条件；客户端按字段形状判断（`briefIsCurrent`、`briefSummary`）。

### 1.5 `BriefSummaryDisplay`（纯展示模型，不落库）

```ts
interface BriefSummaryDisplay {
  summary: string     // 可直接渲染；截断时已含末尾 `…`；空串表示无简述
  truncated: boolean  // 源文本超过 300 code point，已被显示层裁剪
  legacy: boolean     // true = 由旧 v1 analysis/direction 派生
}
```

派生规则（`pipelineView.briefSummary`）：

1. `pipeline.brief` 缺省/非对象 → `{summary:'', truncated:false, legacy:false}`。
2. 防御代次：`pipeline.analysisId` 与 `brief.analysisId` 都存在且不等 → 空（真实流程中 `startAnalysis` 整条替换不会产生 stale brief）。
3. 若 `brief.summary` 为字符串且 trim 后非空：`text = brief.summary.trim()`、`legacy=false`；否则用旧字段：`text = [brief.analysis.trim(), brief.direction.trim()].filter(Boolean).join('；')`，若非空则 `legacy=true`。
4. 裁 `text` 到 code point：`points = Array.from(text)`；`points.length <= 300` → 原样、`truncated:false`；否则 `points.slice(0, 299).join('') + '…'`、`truncated:true`。**显示总长（含 `…`）≤300 code point**。
5. 不修改 brief / pipeline；不取 featurePaths / candidates / spec / plan。

示例：

- 新 summary 300 字 → `truncated:false`, 原样。
- 新 summary 301 字（若坏数据落库）→ 前 299 + `…`, `truncated:true`, `legacy:false`。
- 旧 `analysis`='原因 A'、`direction`='方向 B' → `'原因 A；方向 B'`, `legacy:true`。
- 旧拼接近 400 字 → 前 299 code point + `…`（总计 300）, `legacy:true`, `truncated:true`。
- 旧 001 无 brief → 空；`BriefBlock` 不渲染「简述」。

### 1.6 `SddChangeDisplay` / `SpecChangesDisplay`（纯展示模型，不落库）

```ts
interface BriefFeatureDisplay {
  path: string
  action: 'modify' | 'create'
  label: string                 // 修改 / 新建
}

interface SddChangeDisplay {
  path: string
  action: 'modify' | 'create'
  label: string
  files: string[]               // 当前 sddChanges.features[].files（repo 相对）
  created: string[]             // 其中 new/A 的文件（保留供展示）
}

type SpecChangeStage = 'none' | 'planned' | 'actual' | 'both'

interface SpecChangesDisplay {
  stage: SpecChangeStage
  planned: BriefFeatureDisplay[]   // 当前 brief.featurePaths（仅 briefIsCurrent）
  actual: SddChangeDisplay[]       // 当前 sddChangesForDisplay（analysisId+fixCommit 匹配）
  candidates: string[]             // 当前 brief.candidates（仅展示）
  hasChanges: boolean              // planned.length>0 || actual.length>0（候选不算）
  changeCount: number              // planned+actual 中不同 path 数（不含候选）
}
```

派生规则（`pipelineView.specChangesForDisplay`）：

1. `pipeline.sdd?.enabled !== true` → 全空：`{stage:'none', planned:[], actual:[], candidates:[], hasChanges:false, changeCount:0}`（覆盖 SDD 关闭与旧 001）。
2. `planned`/`candidates` 仅当 `briefIsCurrent(pipeline)` 时取 `briefFeatures(pipeline)` 的值；否则空。
3. `actual` = `sddChangesForDisplay(pipeline)`（要求 `sddChanges.analysisId === pipeline.analysisId` 且 `fixCommit` 匹配且 features 非空）。
4. `stage`：两者皆空 `none`；只 planned `planned`；只 actual `actual`；都有 `both`。
5. `hasChanges` 只看 planned/actual；`changeCount = new Set([...planned.map(f=>f.path), ...actual.map(f=>f.path)]).size`（同 path 只计一次；candidates 不计）。
6. planned 与 actual 不合并、不去重；相同 path 可在两节各出现一次，动作各以其记录为准。
7. 全部同步派生，无 fetch、无写入。

## 2. 校验规则

### 2.1 `validateBrief(raw, { sddEnabled })` — 新报告严格（`pipelineModel.js`）

返回 `{ ok, value?: {summary, featurePaths, candidates}, errors: string[] }`；一次列出全部错误；失败不写入任何字段。

| 规则 | 内容 |
| --- | --- |
| 对象 | `brief` 必须是普通对象（非数组/null）→ `brief 必须是对象` |
| `summary` 类型 | 必须字符串 → `brief.summary 必须是字符串（1–300 字）` |
| trim 后空 | `brief.summary` trim 后为空（含仅空白/换行）→ `brief.summary 不能为空（1–300 字）`；若原对象只有旧 `analysis`/`direction`，附加「旧格式 analysis/direction 已不再接受」 |
| 长度 | `Array.from(trimmed).length > 300` → `简述最多 300 字（brief.summary 当前 N 字）`；**不截断、不写半成品**。300（含 300 emoji）通过；301 拒绝 |
| 存储值 | `value.summary = trimmed`（内部空白/换行原样保留；`\r\n` 计 2 个 code point） |
| 旧字段 | 不读取、不写入；raw 里带旧字段且无 summary → 拒绝；带合法 summary 时旧字段按未知字段忽略 |
| `schemaVersion` 等 | raw 的 `schemaVersion`/`analysisId`/`recordedAt` 忽略，插件写 v2 与自己的值 |
| `featurePaths` | **与 002 完全相同**：必须数组；≤8；每项对象；path trim 后匹配 `^specs/[0-9]{3,}-[a-z0-9]+(?:-[a-z0-9]+)*$`、≤120、slug ≤60、禁 `\`、绝对/盘符/`..`/空段/尾 `/`/空白/控制/`:`；action ∈ modify/create；路径按小写去重 |
| `candidates` | **与 002 完全相同**：可选（缺省 `[]`）；数组 ≤5；每项须通过同样 path 语法且去重；不得与 featurePaths 重复（大小写不敏感） |
| SDD 开 | `featurePaths.length >= 1`，否则「未给出 feature 路径」 |
| SDD 关 | `featurePaths.length === 0` 且 `candidates.length === 0`，否则「未启用 SDD 时不应给出 feature 路径」 |

`validateBrief` 的 `sddEnabled` 选项未给时按 false（与现状一致）。

### 2.2 `validateStoredBrief(brief, { sddEnabled })` — 已存记录读取/修复（新增）

返回 `{ ok, value?: { legacy, summary?, analysis?, direction?, featurePaths, candidates }, errors: string[] }`。适用 `startFix` 与后续只读兼容路径；**不用于新 report**。

| 分支 | 接受条件 |
| --- | --- |
| 新 v2 | 非空/合法 `summary`（同 §2.1 的 trim、≤300 code point 规则）+ §2.1 的 featurePaths/candidates/sdd 规则；`legacy:false` |
| 旧 v1 | 无合法 summary 时：`analysis` 与 `direction` 必须都是 trim 后非空字符串且各自 ≤1000 UTF-16 码元（002 原规则，`String.length`）；再走 §2.1 的 featurePaths/candidates/sdd 规则；`legacy:true` |
| 选择 | 有非空 `summary` 时按新 v2 校验（即使同时带旧字段也不回退）；两种都无效 → 全部错误列出、拒绝 |
| 插件字段 | 不信任/不改写 raw；函数不修改入参 |

- `startFix` 继续另外检查 `brief.analysisId === pipeline.analysisId`、`sdd.analysisId === analysisId`、`sdd.baseSha === pipeline.baseSha`，并用 `value.featurePaths` 做基准树路径复核/`sddFix` 授权；这些步骤与 002 完全一致。
- 旧 002 记录即使 `schemaVersion:1` 也不会被改写；新记录 v2 通过同一 stored 校验。
- 旧 001 无 brief 仍由 `startFix` 的 `if (!brief…)` 拒绝（「缺少结构化分析简述…请重新分析」）；`briefIsCurrent` 仍 false。

### 2.3 Host 写入（`report`）

顺序不变（状态/agent → `validateSpec` → `validatePlan` → **`validateBrief`** → SDD 上下文 → 基准树路径 → 只读快照 → 再查代次 → 写入）：

```ts
const brief = {
  schemaVersion: 2,
  analysisId: latestPipeline.analysisId,
  summary: briefResult.value.summary,
  featurePaths: briefResult.value.featurePaths,
  candidates: briefResult.value.candidates,
  recordedAt: now,
}
```

- 校验失败：`{ok:false, summary:'分析简述不合法：…'}`，不改 `pipeline.status/spec/plan/brief`（只读快照违规的现有 `failed` 恢复行为不变）。
- 成功后：`status:'analyzed'`、`summary/files/steps/spec/plan` 照旧写入；顶层 `summary` 仍是长分析摘要、`brief.summary` 是简述，二者互不覆盖。
- 旧 002 记录想得到新格式只能重新分析（`startAnalysis` 整条替换 pipeline）；只读续用旧格式不写回。

### 2.4 客户端形状/代次门禁（`briefIsCurrent`）

在 002 现有检查（brief/sdd 对象、analysisId 双方匹配、featurePaths 1..8 格式/action/去重、SDD 开/关对 featurePaths 数量约束）基础上替换文本字段检查：

- 新格式：`typeof brief.summary === 'string'` 且 trim 非空且 code point ≤300 → 文本合法；若 trim 非空但 >300 → 该 brief 不 current（不回退旧字段）。
- 否则（无可用 summary 字符串）：旧 `analysis` 与 `direction` 都 trim 非空 → 文本合法（不新增长度上限，保持旧 002 可修复）。
- 其余（summary 空且无旧字段等）→ false。

`panelActions` 的 `fix` 仍 = `structured && briefIsCurrent(pipeline)`；其他动作/门禁不变。

## 3. 可见性矩阵（UI）

| 场景 | `briefSummary` | 默认显示「简述」 | 详情按钮 | 详情内「Spec 文档改动」 | 「Spec 改动」按钮 / Drawer | 详情外 `sddViolations` |
| --- | --- | --- | --- | --- | --- | --- |
| 新 v2，SDD 关，无 featurePaths/sddChanges | summary | 是 | 有（展开后 display 有内容） | 无 | 无 | 有数据则显示 |
| 新 v2，SDD 开，仅 planned（分析完成未修复） | summary | 是 | 有 | 有（计划节 + 提示） | 有（count=planned 去重数） | 有数据则显示 |
| 新 v2，SDD 开，仅 actual（sddChanges 当前） | summary | 是 | 有 | 有（实际节 + 文件） | 有 | 有数据则显示 |
| 新 v2，SDD 开，planned + actual | summary | 是 | 有 | 两节对照（同 path 不合并） | 有（count 去重） | 有数据则显示 |
| 有 candidates，另有 planned/actual | summary | 是 | 有 | 区块内候选节「候选（未确定，非授权目标）」 | 有；候选不计 count | 有数据则显示 |
| 只有 candidates（无 planned/actual） | summary | 是 | 有 | 无（不显示空区块） | **无** | 有数据则显示 |
| 旧 002 v1 + sdd 合法 | 由 analysis/direction 拼接（可截断） | 是（`legacy`） | 有 | 同新 v2（按旧 brief.featurePaths 等） | 有（若 planned/actual 有数据） | 有数据则显示 |
| 旧 001 无 brief | 空 | 否（旧摘要/规格/计划分支） | 无新详情按钮 | 无 | 无 | 沿用旧展示（若有） |
| SDD 关闭（含遗留异常 featurePaths/sddChanges） | summary（若 brief 存在） | 是（若 brief 存在） | 有（若 brief 存在） | 无 | 无 | 有数据则显示 |

- 「详情内容有数据才显示」：`pipeline.summary` 空则不显示分析详情文本；`files`/`steps` 为空不显示对应行；`spec`/`plan` 缺省不渲染 `SpecBlock`/`PlanBlock`；无 `hasChanges` 不渲染 Spec 区块（不留空标题）。
- 详情外的独立区块：`fixSummary`（修复结论文本）、`fixReport`、`verification`、`sddViolations`、`error`、修复 footer（分支/提交/PR）始终在详情折叠区域之外；003 不改变它们的数据源与可见条件（`sddViolations` 仍红色 Alert）。
- `truncated` 只在 `briefSummary` 数据中；UI 不额外写「已截断」（省略号已在显示文本里）；不提供悬停全文。

## 4. 状态转移与代次

003 不新增 `PipelineStatus`、不新增字段绑定代次规则。沿用 002：

| 事件 | 对 brief/展示的影响 |
| --- | --- |
| `startAnalysis` | 整条替换 `pipeline`（`{status:'preparing', analysisId,…}`）→ 旧 `brief`/`sdd`/`sddChanges`/`sddViolations` 全部消失；旧卡不显示旧简述/Spec 改动。 |
| `report` 成功 | 写 v2 `brief`（`analysisId` 当前）+ 既有 spec/plan/summary/files/steps；`sdd` 保持本次快照。 |
| `report` 失败（校验/旧形状） | 不写 brief、不改状态（只读快照违规的既有 `failed` 分支除外）。 |
| `startFix` 成功（v2 或旧 v1） | 原有流程：写 `sddFix`，清 `sddChanges/sddViolations/fixReport/verification…`；brief 保留。旧 v1 brief 原样保留。 |
| `watchFixSession` 成功 | 写当前 `sddChanges`（绑定新 `fixCommit`）；展示 `actual` 取它。brief 不变。 |
| 修复失败/违规 | 既有行为：清 `sddChanges`/`fixCommit`、写 `sddViolations`（全部原有）；`hasChanges` 可能回落到只有 planned（若 brief 仍有 featurePaths）。 |
| 重新分析/发布 | 既有规则；`pr_ready` 后 ID 不透支展示；旧 PR 幂等早退不变。 |

不变量：

1. `brief.analysisId` 匹配当前 `analysisId` 才被 `briefIsCurrent` 用于客户端修复门/Spec planned/candidates；展示简述做防御性代次检查。
2. `specChangesForDisplay.actual` 必须同时匹配 `analysisId` 与 `fixCommit`（复用 `sddChangesForDisplay`）。
3. `candidates` 永远不是 `featurePaths`、不进入 `changeCount`、不授权写入。
4. 旧记录不迁移：v1 brief 的字段与 v1 schemaVersion 留在原处。

## 5. 持久化示例

新报告（SDD 开、正常修改一个 feature；`fixCommit` 后）：

```json
{
  "status": "verified",
  "analysisId": "a1b2…",
  "baseSha": "7a4e3be…",
  "summary": "长分析摘要（进入分析详情）…",
  "files": ["src/x.js:42"],
  "steps": ["运行测试"],
  "spec": { "…": "原有结构" },
  "plan": { "…": "原有结构" },
  "brief": {
    "schemaVersion": 2, "analysisId": "a1b2…",
    "summary": "错误码被归为 other，导致参数错误统计偏低。",
    "featurePaths": [{ "path": "specs/001-usage-dashboard", "action": "modify" }],
    "candidates": [], "recordedAt": 1790000000000
  },
  "sdd": { "schemaVersion": 1, "analysisId": "a1b2…", "mode": "auto", "enabled": true, "hasSpecify": true, "baseSha": "7a4e3be…", "detectedAt": 1790000000000 },
  "sddChanges": {
    "schemaVersion": 1, "analysisId": "a1b2…", "fixCommit": "c0ffee…", "recordedAt": 1790000002000,
    "features": [{ "path": "specs/001-usage-dashboard", "action": "modify", "files": ["specs/001-usage-dashboard/spec.md", "specs/001-usage-dashboard/plan.md", "specs/001-usage-dashboard/tasks.md"], "created": [] }]
  },
  "fixReport": { "…": "原有结构" }
}
```

旧 002（保持原样，只读兼容）：

```json
{
  "brief": {
    "schemaVersion": 1, "analysisId": "a1b2…",
    "analysis": "分析结果", "direction": "修复方向",
    "featurePaths": [{ "path": "specs/001-existing", "action": "modify" }],
    "candidates": [], "recordedAt": 1790000000000
  }
}
```

旧 001：没有 `brief`（也没有 `sdd`），只读展示旧 `summary/files/steps/spec/plan`，不显示「简述」/「Spec 改动」，修复按钮不可用（需重新分析）。

## 6. 不变量 / 变更面

- 新增字段只有：`pipeline.brief.schemaVersion` 的取值 2、`pipeline.brief.summary`；旧的 `analysis`/`direction` 不再由 003 写入（保留旧记录原值）。
- 不新增 `pipeline` 顶层字段、状态、sdd 字段、配置、路由、依赖。`pipeline.summary`（长分析）与 `brief.summary`（简述）同名不同层，互不覆盖。
- `pipeline.sdd`/`sddFix`/`sddChanges`/`sddViolations`/`analysisWorkspaceCheck` 形状与代次规则不变；`publishGate`/PR 正文读 `brief.featurePaths` 的方式不变（新旧形状都有且规则相同）。

## 后续修订（2026-12-25，用户反馈 #7）

为覆盖旧 001 无 `brief`、仅有旧 `summary`/`spec`/`plan` 的记录：`briefSummary` 的新展示模型在「没有 `brief` 对象且存在旧 `pipeline.summary`」时回退为兼容简述（trim 后按 code point 截到 ≤300，`legacy:true`；没有 summary 返回空；存在 `brief` 对象时不回退旧 summary）。旧 001 的 `summary`/`spec`/`plan`/`files`/`steps` 进入默认折叠的分析详情；`fixSummary`/`fixReport`/`verification` 移入独立的默认折叠「修复与验证详情」区。数据不迁移、不新增字段；前文「旧 001 无 brief → 空」「旧 001 沿用旧展示」的展示矩阵描述由本修订覆盖。
