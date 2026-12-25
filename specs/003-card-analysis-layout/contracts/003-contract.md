# Contracts: `brief.summary`、旧记录兼容、卡牌展示与 Spec 改动只读入口

**Feature**: 003-card-analysis-layout | **Date**: 2026-12-25 | **Plan**: [../plan.md](../plan.md) | **Data model**: [../data-model.md](../data-model.md)

本文件定义实现与测试必须遵守的契约。字段/派生细节以 data-model 为准；行号为 2026-12-25 HEAD `a18d155` 的快照。**002 的配置、路由、状态机、SDD 授权、发布门与 PR 正文契约不变**。

## C1. 工具契约：`qq_issue_pipeline`（report 的 brief）

### C1.1 输入 schema（`index.js:4672-4697`）

```json
{
  "brief": {
    "type": "object",
    "description": "report 必填：卡牌简述（summary，1–300 个 Unicode code point，trim 后）与 Spec Kit feature 路径；覆盖分析结果、修复/优化方向。",
    "properties": {
      "summary": {
        "type": "string",
        "description": "卡牌简述（trim 后 1–300 个 Unicode code point，按 code point 计）。bug 写根因/疑似根因或影响；优化写方向/目标；不得复制验收标准、完整文件清单或长实现步骤。不写入时超过 300 会被拒绝。"
      },
      "featurePaths": {
        "type": "array",
        "description": "已确定的写入目标；SDD 启用时 1–8 条，未启用时必须为空数组 []。",
        "items": {
          "type": "object",
          "properties": {
            "path": { "type": "string", "description": "specs/<3 位及以上数字>-<slug>" },
            "action": { "type": "string", "enum": ["modify", "create"] }
          },
          "required": ["path", "action"]
        }
      },
      "candidates": { "type": "array", "items": { "type": "string" } }
    },
    "required": ["summary", "featurePaths"]
  }
}
```

- 必须**删除** `analysis`/`direction` 属性与必填要求。
- **不设置** JSON Schema `maxLength: 300`（该关键字按 UTF-16 计量，会误拒 300 个 emoji）；限制在 `validateBrief` 中执行，description 说明 code point。
- 顶层 `required` 仍只有 `['id','action']`（`brief` 由 report 的 execute 强制）；`spec`/`plan` schema 不变。
- 工具 description / action description 更新为 report 必须同时带 **spec + plan + brief**（brief 为 `summary` 形状，简述 ≤300 code point）。
- 顶层 `summary` 属性 description 更新为「report 时的较长分析摘要（进入分析详情）；不是 brief.summary 简述」；参数名/类型/语义不变。

### C1.2 `report` 行为

按现状顺序（`index.js:4792-4800` 附近为校验段，写入在 4869-4890）：

1. 状态 `analyzing`、`exec.agent.id === pipeline.analysisAgentId`（fail closed）不变。
2. `validateSpec(args.spec)` → `validatePlan(args.plan, spec)` 顺序与错误文案不变。
3. **`validateBrief(args.brief, { sddEnabled })` 改为严格新形状**（`validateBrief` 只接受合法 `summary`）；失败返回 `{ok:false, summary:'分析简述不合法：…'}` 且**不改任何状态/字段**。旧形状-only（只有 `analysis`/`direction`）被拒，错误含「旧格式 analysis/direction 已不再接受」。
4. SDD 上下文、基准树路径校验、只读工作区快照、代次复查：**完全按 002 不变**。
5. 写入 brief（改为）：
   ```js
   const brief = { schemaVersion: 2, analysisId, summary: briefResult.value.summary, featurePaths, candidates, recordedAt: now }
   ```
   不写 `analysis`/`direction`。
6. 顶层 `summary`（长分析摘要）+ `files` + `steps` 仍按原逻辑写入。`status:'analyzed'`、issue `open→doing`、`analysisWorkspaceCheck` 不变。
7. 成功 summary 文案可保留（含 AC 数 / 文件数 / feature 路径数）；非契约。

错误契约：失败不写半成品（brief 不出现、状态不变；唯一例外仍是 002 的只读快照违规 → `failed` + 恢复 worktree）。分析会话可压缩 summary 后重报。

### C1.3 其它 action

`fail`、`fix_report`、`verify_report` 的形状/校验/绑定/草稿语义**全部不变**；它们不需要 brief。`qq_autofix` 工具/路由不变。

## C2. 分析提示词契约（`analysisBrief`，`index.js:2132-2191`）

prompt 必须同时满足（措辞可调）：

- `brief` 示例只含 `summary` / `featurePaths` / `candidates`，**不含** `analysis` / `direction`：
  - SDD 开：`{"summary":"简述（≤300 字）","featurePaths":[{"path":"specs/001-existing","action":"modify"}],"candidates":[]}`
  - SDD 关：`{"summary":"简述（≤300 字）","featurePaths":[],"candidates":[]}`
- 明确要求 `brief.summary`：trim 后 1–300 个 Unicode code point；超长先压缩再提交，**服务端不截断**；bug 写根因/疑似根因或影响（可带置信度），优化写优化方向/目标；不得复制验收标准、完整文件清单、长实现步骤。
- 明确区分「工具顶层 `summary` 仍是较长的分析摘要（进入分析详情）」与「`brief.summary` 是卡牌简述」；`files`/`steps` 保留。
- 现有 SDD 规则原样保留（只读 `.specify/memory/constitution.md`、`specs/`；`featurePaths` modify 需基准有 `spec.md`、create 不得存在；无法确定用 fail + 候选；禁止执行脚本；关闭时不读不写且 featurePaths 必须 `[]`；`.specify/scripts` 禁止）。
- 现有「只读、不可信数据、完成后必须 report spec+plan+brief」要求保留。

## C3. Host 校验与旧记录兼容契约（`pipelineModel.js` / `index.js`）

### C3.1 导出函数

```js
// 新报告（严格；report 调用点 index.js:4797）
export function validateBrief(raw, options = {}) // → {ok, value?:{summary,featurePaths,candidates}, errors:string[]}

// 已存记录读取/修复（兼容 v1+v2；startFix 调用点 index.js:3228 替换为它）
export function validateStoredBrief(raw, options = {}) // → {ok, value?:{legacy,summary?,analysis?,direction?,featurePaths,candidates}, errors:string[]}
```

- `validateBrief` 只接受新 v2 输入形状（raw：summary 必有）；不把旧 analysis/direction 当文本来源；featurePaths/candidates/sddEnabled 规则与原 002 完全一致（复用同一 helper）。
- `validateStoredBrief`：有合法非空 `summary` 按新形状校验（≤300 code point）；无可用 summary 时接受旧 v1（`analysis` 与 `direction` 均 trim 非空、各 ≤1000 UTF-16 码元，沿用旧规则）；路径/候选/sdd 规则仍生效；两者都无效则 `ok:false`。不修改入参，不写回。
- 错误文案：新 summary 缺失/空包含 `summary`；超长必须包含「**简述最多 300 字**」与当前 code point 数；旧-only 形状的拒绝信息说明旧字段已不再接受。其余可沿用 002 中文错误。
- **`startFix` 其余一字不改**：`brief.analysisId === pipeline.analysisId`、`sdd` 匹配、`validateFeaturePathsAgainstBase`、create 重试 `sddFix` 授权、进入 fixing 清空旧 `sddChanges/sddViolations` 等全部保持。旧 002 记录在合法状态下**必须可以进入修复**；旧 001 无 brief 仍被拒。
- `brief` 的 `analysisId`、路径、SDD 授权仍由 Host 以当前代次校验；客户端只做形状/代次门禁。

### C3.2 不改的 Host 契约

`startAnalysis`/`watchAnalysisSession`/`watchFixSession`/`verify_report`/`publishGate`/`buildPullRequestBody`/`verificationBrief`/`classifySddChangeSet`/`missingRequiredSddDocs`/`sddHistoryViolations` 与 `/qq-bot/*` 路由、`Config` schema **均不改**。`publishGate` 与 PR 正文只读 `brief.featurePaths`（v1/v2 都有）；PR 正文不引用 brief 文本，输出与 002 逐字一致（同一 fixture）。

## C4. 客户端纯函数契约（`src/client/pipelineView.ts`）

```ts
export interface BriefSummaryDisplay { summary: string; truncated: boolean; legacy: boolean }
export function briefSummary(pipeline: IssuePipeline | undefined | null): BriefSummaryDisplay
// 空 → {summary:'',truncated:false,legacy:false}
// 新 summary 优先（trim，legacy:false）；否则旧 analysis+direction 用 '；' 拼接（legacy:true）
// 显示文本按 Array.from code point 裁到 ≤300（超长时 299 个 code point + '…'），truncated 标记；不改存储
// pipeline.analysisId 与 brief.analysisId 都有且不等 → 空（防御 stale）

export interface BriefFeatureDisplay { path: string; action: 'modify' | 'create'; label: string }
export interface BriefDisplay { features: BriefFeatureDisplay[]; candidates: string[] } // 002 的 analysis/direction 字段移除
export function briefFeatures(pipeline: IssuePipeline | undefined | null): BriefDisplay
// 与 002 同样的过滤/标签映射，只是不再返回 analysis/direction

export interface SddChangeDisplay { path: string; action: 'modify' | 'create'; label: string; files: string[]; created: string[] }
export function sddChangesForDisplay(pipeline: IssuePipeline | undefined | null): SddChangeDisplay[] // 不变

export type SpecChangeStage = 'none' | 'planned' | 'actual' | 'both'
export interface SpecChangesDisplay {
  stage: SpecChangeStage
  planned: BriefFeatureDisplay[]
  actual: SddChangeDisplay[]
  candidates: string[]
  hasChanges: boolean
  changeCount: number
}
export function specChangesForDisplay(pipeline: IssuePipeline | undefined | null): SpecChangesDisplay
// sdd?.enabled !== true → 全空；planned/candidates 仅 briefIsCurrent；actual 仅 sddChangesForDisplay 当前值
// stage: none/planned/actual/both；hasChanges = planned.length>0 || actual.length>0（候选不算）
// changeCount = planned+actual 的不同 path 数；候选不算。planned/actual 不合并。
```

- `briefIsCurrent(pipeline)`：在 002 的 sdd/路径/代次检查上，文本条件为新 `summary`（trim 非空且 ≤300 code point）**或**旧 `analysis`+`direction` 都 trim 非空（不新增长度上限）；不合法返回 false。`panelActions` 逻辑不变（`fix = structured && briefIsCurrent`）。
- 其他既有导出/行为（状态标签、`verificationIsCurrent`、`panelActions`、`sddChangesForDisplay`）不变。
- 这些函数无 React/antd import，可在 Node 直接 import TS 文件测试。

## C5. UI 契约（`IssuePanel.tsx` + 新增 `SpecChanges.tsx`）

### C5.1 有 brief 的卡（v2 或旧 v1）

- 默认可见：状态等 header、`fixSummary`（若有）、**「简述：」**（`briefSummary(pipeline).summary`，≤300 code point；只在非空时渲染）、`error`、`sddViolations` Alert（红色，若有）、修复 footer（分支/提交/文件数/PR）、修复/验证按钮由既有 `panelActions` 决定。
- 「简述」区**不得**渲染 `featurePaths`、`candidates`、spec、plan、长 `pipeline.summary`；这些只在详情/ Spec 视图中。
- 一行按钮（链接风格）：
  - 「展开分析详情 / 收起分析详情」：`useState(false)` 默认收起；`aria-expanded={detailsOpen}`；`aria-controls` 指向展开区域 id（`useId` 生成）；点击只切本地 state。
  - 「Spec 改动（N）」：仅 `hasChanges` 时出现；N=`changeCount`（不同 path 数）；点击只打开抽屉（`setSpecOpen(true)`），不 POST/不改变流水线状态。
- 展开详情（默认不渲染；展开后依次，有数据才出现，无空标题）：
  1. 长分析 `pipeline.summary`（「分析详情：」+ pre-wrap）；
  2. 相关文件 `files`；
  3. 步骤 `steps`；
  4. `SpecBlock`（若有 spec）；
  5. `PlanBlock`（若有 plan）；
  6. **末尾** `SpecChangesBlock`（仅 `hasChanges`）。
- 详情外独立保留（不放入折叠区）：`sddViolations`、`fixSummary`、`fixReport`、`verification`、`error`、修复 footer。`sddViolations` 始终可见（非折叠）。
- 原先详情外的「SDD 文档变更」块移除；实际 SDD 改动只在详情末尾（折叠）+ 抽屉中展示。
- 15s 刷新：由 `IssueCard key=issue.id` 保持 `PipelineBlock` 挂载 → `detailsOpen`/`specOpen` 保持；筛选卸载卡片时重置为 false。不得因刷新触发后端动作。

### C5.2 旧 001 无 brief 的卡

- 保持 002 前/002 中的旧分支：原 140 字摘要折叠（`open`）、files/steps 按展开显示、`SpecBlock`/`PlanBlock` 直接显示、`sddViolations` 可见；**不显示**「简述」「展开分析详情」「Spec 改动」。无 `brief` 不伪造简述。

### C5.3 `SpecChanges.tsx`

- 导出 `SpecChangesBlock({ changes })` 与 `SpecChangesDrawer({ open, onClose, changes })`；同一份 `SpecChangesDisplay` 传入详情与抽屉（同源）。
- `SpecChangesBlock` 标题「Spec 文档改动」；小节仅在有内容时渲染：
  - planned 非空：「计划改动」+ 每项 Tag（修改/新建）+ path；提示「计划改动，点击修复后才会写入」。
  - actual 非空：「实际改动」+ 每项 Tag + path + `files`（文档文件列表；空显示「（无文档文件）」）。
  - candidates 非空：「候选（未确定，非授权目标）」+ 路径列表。
- Drawer：antd `Drawer`，`placement="right"`、`width={460}`、`destroyOnHidden`、`open={specOpen && hasChanges}`、`onClose` 只关抽屉；`closable={false}` + 标题栏自绘关闭按钮（`aria-label="关闭"`）+ 底部「关闭」按钮（同 `SettingsDrawer` 惯例）；`keyboard` 保持默认（Esc 可关）、`maskClosable` 默认。标题「Spec 改动」。
- **只读**：无表单、无保存/提交/修复按钮；无 fetch/XHR/EventSource；不 import 网络工具；点击/关闭不产生 POST，不改 issue/pipeline。`IssuePanel.tsx` 新增逻辑不增加 `fetch(` 调用点（现有 2 处：读取 board 与 runAction）。
- `SpecChangesBlock`/`SpecChangesDrawer` 不得引用 `brief.analysis`/`brief.direction`/`brief.summary` 原文（只接收派生后的 `SpecChangesDisplay`）。

## C6. 不变契约清单（回归必测）

- 工具 schema：`spec`/`plan`/`fixReport`/`verification` 形状、`top-level required ['id','action']`、action enum 不变；§C1 仅上述 brief 变更。
- HTTP：`POST /qq-bot/analyze|fix|publish`、`GET /qq-bot/issues` 路径/鉴权/请求体不变；`/qq-bot/fix` 仍只 `{id}`；无新路由。
- SDD：`autoFix.sddMode` 三值与默认；analysis snapshot；`sddFix` 授权/重试；`sddChanges` 匹配门；白名单/必需文档/历史规则；PR「SDD 文档变更」小节与 `publishGate` 不变。修复授权仍只来自 stored `brief.featurePaths`（v1/v2 同路径规则），candidates 永不授权。
- 配置/设置：字段计数仍 **4 / 7 / 12**；`configModel.ts` 不改；不新增配置。
- 流水线状态机：状态枚举/转移不变；`startAnalysis` 整条替换清空旧 brief/sdd/sddChanges 的行为不变。
- 构建：不新增依赖、不改 `build.mjs`/`vite.config.mjs`；`react`/`react-dom` external 不变；改 src 后由 `pnpm build` 生成 `dist/client.js`，无 `process.env` 残留。
- PR 正文：`buildPullRequestBody` 输出与 002 相同（不含简述文本/不改 SDD 小节）；`redactTree`/`scrubSecrets` 不受影响。

## C7. 测试对应关系

| 契约 | 覆盖 |
| --- | --- |
| C1/C2 | `test/smoke.mjs`（schema/提示词/300-301-emoji/旧形状拒绝/写入 v2 无旧字段）；`test/pipeline-model.mjs`（validateBrief 全边界） |
| C3 | `test/pipeline-model.mjs`（validateStoredBrief 新旧/边界）；`test/smoke.mjs`（旧 v1 brief 修复成功；旧 001 拒绝；gate/PR 回归） |
| C4 | `test/pipeline-view.mjs`（briefSummary/briefFeatures/briefIsCurrent/specChanges 矩阵） |
| C5 | `test/pipeline-view.mjs` 的源码契约断言（默认折叠/aria/标签/位置/无 fetch/旧分支/sddViolations 折叠外）+ quickstart §3 人工 |
| C6 | 既有 smoke/pipeline-model/pipeline-view 断言尽量不改语义；`test/settings-model.mjs` 原样 4/7/12 |

## 后续修订（2026-12-25，用户反馈 #7）

旧 001 无 `brief` 的卡也走统一紧凑布局：`briefSummary` 从旧 `pipeline.summary` 显示层截取 ≤300 code point 作为简述（不写存储、不伪造新 brief）；旧 summary/spec/plan/files/steps 进入默认折叠的分析详情；`fixSummary`/`fixReport`/`verification` 放入独立、默认折叠的「修复与验证详情」区；`sddViolations`、`pipeline.error`、分支/提交/PR 短元数据保持可见。前文「旧 001 无 brief 分支保持旧布局」「fix/verification 在折叠条件之外」的描述由本修订覆盖。其他 API/路由/状态机/授权/发布门契约不变。
