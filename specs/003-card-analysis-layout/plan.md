# Implementation Plan: 问题卡牌分析区优化（简述 / 分析详情 / Spec 改动）

**Branch**: `003-card-analysis-layout` | **Date**: 2026-12-25 | **Spec**: [spec.md](./spec.md)

**基线**: `a18d155`（叠在尚未合并 main 的 `002-sdd-doc-sync` 之上；002 的 `brief`/`sdd`/`sddChanges` 是本次直接起点）

## Summary

把一张问题卡的分析区改成三层，且**只改展示与一份输出契约**：

1. **简述**：新分析只提交 `brief.summary`（trim 后 1–300 个 Unicode code point），卡牌默认只显示这一句；`brief.analysis` / `brief.direction` 不再由新报告接受，但旧 002 已存记录仍可读、仍可修复，不迁移不改写。旧 001（无 `brief`）保持原布局。
2. **分析详情**：`pipeline.summary`（长分析）、`files`、`steps`、`spec`、`plan` 放进有 `aria-expanded` 的「展开分析详情 / 收起分析详情」按钮控制区域，默认收起；末尾追加「Spec 文档改动」区块。`fixSummary` / `fixReport` / `verification` / `sddViolations` 仍在详情外。
3. **Spec 改动**：由当前 `brief.featurePaths`（计划）与当前 `sddChanges`（实际）派生只读视图，在详情内展示，同时由卡牌上的「Spec 改动」按钮打开 antd `Drawer`（与 `SettingsDrawer` 同一交互风格，已在包内）。`candidates` 只在该视图内标注为未确定候选，不触发入口、不进入授权目标。

不新增依赖、HTTP 路由、配置字段、流水线状态或门禁；PR 正文与 SDD 写入授权完全不变。改 `src/client` 后用 `pnpm build` 重新生成 `dist/client.js`。

配套产物：[research.md](./research.md)（决策与备选）、[data-model.md](./data-model.md)（形状/校验/展示矩阵）、[contracts/003-contract.md](./contracts/003-contract.md)（工具、提示词、纯函数与 UI 契约）、[quickstart.md](./quickstart.md)（离线 + 人工验证步骤）。

## Technical Context

**Language/Version**: Host 为 Node.js ESM JavaScript（Node 22 验证）；客户端为 TypeScript/TSX + React 18（宿主 external）+ Ant Design 5 + Vite 8；包管理 pnpm。

**Primary Dependencies**: 不新增。客户端复用已随 `SettingsDrawer` 打包进 bundle 的 antd `Drawer` / `Button` / `Tag`；React 仍走 `dsh.client.external`；不引入 jsdom / testing-library / react-test-renderer。Host 校验继续在零依赖的 `pipelineModel.js`。

**Storage**: 复用 `$DSH_HOME/pm-bot/issues.json` 的 `pipeline.brief`。新报告写入 `schemaVersion: 2` 的 `{summary, featurePaths, candidates}`；现有 002 的 `schemaVersion: 1`（`analysis` + `direction`）留在原记录里，不迁移、不重写。`sddChanges`、`sddFix`、状态机、发布门数据均不变。

**Testing**: 四个既有离线脚本 `test/pipeline-model.mjs`（校验/PR 正文/发布门）、`test/pipeline-view.mjs`（纯展示推导 + 对 `IssuePanel.tsx` / 新增 `SpecChanges.tsx` 的零依赖源码契约断言）、`test/settings-model.mjs`（字段计数仍为 **4 / 7 / 12**）、`test/smoke.mjs`（临时 git 仓库 + 假会话/fetch 集成）。**仓内没有 React 渲染器，也没有 React DOM 测试依赖**；不新增依赖，渲染层用纯 helper 测试 + 源码结构断言 + 真实页面人工验证三层证据。质量门不变：`pnpm test`、`pnpm typecheck`、`pnpm build`；测试数量以实现后的实际输出更新文档，不预填数字。

**Target Platform**: DSH Host 插件 + DSH Web GUI 问题面板；目标仓库只读分析、授权修复等 002 规则不变。

**Project Type**: 单仓库 DSH 插件（Host `index.js` + 零依赖模型 + 浏览器客户端 `src/client/` 构建到 `dist/client.js`）。

**Performance Goals**: 无吞吐指标。新增只有文本裁剪与数组映射（O(字符数)）；每张卡每次渲染最多 300 code point 的简述，无额外网络/存储访问。

**Constraints**: 离线可测；不使用新增依赖；不改构建守卫、React external、配置 schema、HTTP 路由、流水线状态机、SDD 路径授权/文件保护/发布门；旧 001/002 记录不迁移且显示/修复不回归；`sddViolations` 不被折叠；不手改 `dist/`。

**Scale/Scope**: 单张卡最多 300 code point 简述、计划 feature ≤8、候选 ≤5、实际 SDD feature 按 002 校验结果；涉及 `pipelineModel.js`、`index.js`、`src/client/{types,pipelineView,IssuePanel}.ts(x)`、新增 `src/client/SpecChanges.tsx`、四个测试文件与受影响文档 / `dist/client.js`。

## Constitution Check

*GATE：Phase 0 之前通过；Phase 1 设计完成后复核。*

依据 `.specify/memory/constitution.md` v1.0.0：

- **I. 宿主集成契约优先**：PASS。只改 Host 内已有校验/提示词/工具 schema 与零依赖模型；不 import 新模块/DSH 内部包。客户端不新增宿主服务调用，`Drawer` 是现有 antd 依赖里的既有组件（`SettingsDrawer.tsx` 已用），React external 不变。无新路由。
- **II. 构建产物是交付物**：PASS（实施后执行）。改 `src/client` 后 `pnpm build` 重新生成 `dist/client.js` 并纳入提交；`build.mjs` / `vite.config.mjs` 不改；不手改 `dist/`。`Drawer` 已在 bundle 中（设置抽屉导入），预计体积变化很小，以实际构建记录为准。
- **III. 证据先于结论**：PASS。新校验/展示推导放 `pipelineModel.js` / `pipelineView.ts` 并加离线测试；集成用假 sessionController + 临时 git 仓库；组件行为用源码契约检查（无渲染依赖）；真实 DSH 页面视觉/点击只在 quickstart 手工执行后记入 `docs/STATUS.md`，未执行前写「未验证」。
- **IV. 凭据、隔离与最小权限**：PASS。只读视图由已有存储数据派生，不新增写入/授权来源；`brief.featurePaths` 仍是唯一授权目标，`candidates` 只展示；「Spec 改动」按钮与 Drawer 不发起请求、不改变状态；不改 SDD 保护规则。issue/仓库文本仍是不可信数据，新字段只作显示文本（React 文本节点转义，不注入 HTML）。
- **V. 规格驱动与文档真实**：PASS。本 plan 由 003 spec 生成；实现后更新 `README.md`、`docs/AUTO-FIX.md`、`docs/CONFIGURATION.md`（只加简述/展示语义，不加配置）、`docs/DEVELOPMENT.md`、`docs/STATUS.md` 的字段/测试计数/验证结论。002 的历史 spec/plan 不改写，当前事实以 003 为准。不改 `.specify/**`、`spec.md`、`checklists/**`。

**Phase 1 复核**：设计没有引入新的存储集合、路由、状态、依赖或写路径；旧 002 brief 的修复兼容由独立 stored 校验器承担，授权目标仍是 `featurePaths`。仍 PASS。

## Project Structure

### Documentation (this feature)

```text
specs/003-card-analysis-layout/
├── spec.md                      # 已有（不改）
├── checklists/requirements.md   # 已有（不改）
├── plan.md                      # 本文件
├── research.md                  # Phase 0：决策/备选
├── data-model.md                # Phase 1：brief v1/v2、展示模型、可见性矩阵
├── contracts/003-contract.md    # Phase 1：工具/提示词/Host 校验/纯函数/UI 契约
├── quickstart.md                # Phase 1：离线 + 人工验证步骤
└── tasks.md                     # 由后续 /speckit-tasks 生成（本阶段不写）
```

### Source Code（仅列将改动处）

```text
index.js                       # analysisBrief 提示词、qq_issue_pipeline brief schema/写入、
                               # startFix 改用 validateStoredBrief（其余门禁不动）
pipelineModel.js               # validateBrief（新报告严格）、validateStoredBrief（读取兼容）、
                               # 300 code point 计数/裁剪常量与错误
src/client/types.ts            # AnalysisBrief v1/v2 兼容类型（summary?/analysis?/direction?，schemaVersion 1|2）
src/client/pipelineView.ts     # briefSummary、briefFeatures 新形状、briefIsCurrent 兼容旧 brief、
                               # specChangesForDisplay（planned/actual/candidates/stage/count）
src/client/IssuePanel.tsx      # BriefBlock 只显示简述；详情 aria；Spec 改动按钮；移除外层 SDD 变更区
src/client/SpecChanges.tsx     # 新增：SpecChangesBlock（详情内/抽屉共用）+ SpecChangesDrawer（只读）
test/pipeline-model.mjs        # briefRaw 等 fixture 迁移；300/301/emoji/trim/旧形状拒绝；
                               # validateStoredBrief 旧 002 通过、新 002 通过；PR 正文不变
test/pipeline-view.mjs         # BRIEF fixture 迁移；briefSummary/truncate/legacy、specChanges 矩阵；
                               # IssuePanel/SpecChanges 源码契约断言
test/smoke.mjs                 # runAnalysis/sddBrief/直接 report 调用全部迁移 brief.summary；
                               # 300/301/emoji 边界、旧 002 brief 修复成功、旧 001 行为、prompt/schema
test/settings-model.mjs        # 不改：字段计数 4/7/12 与 sddMode 断言保持
docs/{AUTO-FIX,CONFIGURATION,DEVELOPMENT,STATUS}.md, README.md   # 实现后同步
dist/client.js                 # 仅由 pnpm build 生成
```

**Structure Decision**: 延续 001/002 的分层——Host IO 与纯规则分离；新增的 Spec 改动展示是现有 `pipelineView.ts` 的只读派生 + 一个新展示组件文件（包含 `Block` 与 `Drawer`），`IssuePanel.tsx` 只做状态接线。不新增 store、route、config、服务或依赖。

## Design

### D1. 新分析 `brief.summary` 契约（FR-001/002/003）

- **输入形状（`qq_issue_pipeline action=report` 的 `brief`）**：`{ summary, featurePaths, candidates? }`；`required` 改为 `['summary','featurePaths']`，删除 `analysis`/`direction` 的 schema 与写入。JSON Schema 只写描述（说明 1–300 个 Unicode code point、按 code point 计），**不加 `maxLength:300`**——JSON Schema 的 `maxLength` 按 UTF-16 计量，会把 300 个 emoji（UTF-16 长度 600）误拒；最终以代码校验为准。
- **计数与空白策略**（`pipelineModel.validateBrief`）：
  1. `summary` 必须是字符串，否则 `brief.summary 必须是字符串（1–300 字）`。
  2. `value = raw.summary.trim()`（JS `trim()`：去首尾 Unicode 空白含换行）；trim 后为空 → `brief.summary 不能为空（1–300 字）`（仅空白同此）。
  3. 用 `Array.from(value).length` 计 **Unicode code point**，不是 `String.length`（UTF-16 码元）；300 通过、301 拒绝并报 `简述最多 300 字（brief.summary 当前 N 字）`，**绝不静默截断**。
  4. 内部空白/换行不折叠、不重写；`\r\n` 按 2 个 code point 计（与 trim 后原值一致）。显示层用 `whiteSpace: 'pre-wrap'` 呈现，不改存储文本。
  5. 旧 002 字段 `analysis`/`direction` 在新 report 中**不读取、不写入**：只有旧字段没有 `summary` 的 brief 被拒绝（错误提示「旧格式 analysis/direction 已不再接受」）；有合法 `summary` 时额外的旧字段按未知字段忽略，不进入存储。
- **落库形状**（Host `report` 写入）：
  `pipeline.brief = { schemaVersion: 2, analysisId, summary, featurePaths, candidates, recordedAt }`。
  `schemaVersion` 从 1 升到 2 仅用于标识新形状；Host 的读取/修复门按**形状**兼容旧 v1（见 D2），不依赖版本号做唯一判据。`featurePaths` / `candidates` 的语法、数量、去重、SDD 开闭约束与 002 完全相同，不改路径校验/基准树校验。
- **顶层 `summary` 仍是长分析摘要**：`pipeline.summary` 字段及其 `files`/`steps`/`spec`/`plan` 语义完全不变，仍进入分析详情。提示词与工具 `summary` 描述要明确区分「工具顶层 `summary`（较长分析摘要，进入分析详情）」与「`brief.summary`（卡牌简述 1–300 字）」，避免模型把长摘要塞进简述。
- **提示词**（`analysisBrief`，`index.js:2132-2191`）：brief 示例改为 `{"summary":"…","featurePaths":[...],"candidates":[]}`；新增语义要求：
  - bug：写根因/疑似根因或影响（可带置信度）；优化：写优化方向/目标；
  - 不复制验收标准、完整文件清单、长实现步骤；这些留在 `spec`/`plan`/`files`/`steps` 与顶层 `summary`；
  - trim 后 1–300 个 code point，超长先压缩后重报（不能靠截断）；
  - SDD 开启/关闭时的 `featurePaths` 规则原样保留（关闭必须 `[]`，开启 1–8 条由现有路径规则校验）。
- **工具描述**：`qq_issue_pipeline` 的 description/action 描述由 `spec+plan+brief` 继续，但补「report 必须带合法 `brief.summary`（≤300 字）」；顶层 `summary` 描述补「较长分析摘要（进入分析详情）」。

### D2. 新旧 brief 的校验分层与旧 002 兼容（FR-005）

现状只有 `validateBrief`（002 形状），`report`（`index.js:4797`）与 `startFix`（`index.js:3228`）共用。新需求下这两个入口的接受集合不同，必须拆开：

| 入口 | 函数 | 接受 | 拒绝 |
| --- | --- | --- | --- |
| 新 report（写入前） | `validateBrief(raw,{sddEnabled})`（**保持原名，改严格**） | 新形状合法 `summary` + 原 featurePaths/candidates 规则 | 无 summary 的旧形状、空/仅空白、>300 code point、旧路径规则等 |
| 已存记录读取 / `startFix` | 新增 `validateStoredBrief(brief,{sddEnabled})` | ① 新 v2（非空合法 summary）；② 旧 v1（`analysis`+`direction` 均为 trim 后非空字符串，长度沿用旧规则 ≤1000 UTF-16 码元） | 两种形状都不合、任一旧字段为空/超长、路径/候选/SDD 约束不合法 |

- 两个函数都把 featurePaths/candidates/sddEnabled 的校验抽成同一内部 helper，避免两套路径规则漂移。返回值：`validateBrief` → `{ok,value:{summary,featurePaths,candidates}}`；`validateStoredBrief` → `{ok,value:{legacy,summary?,analysis?,direction?,featurePaths,candidates}}`（`startFix` 只用 `value.featurePaths`）。
- `index.js` 的 `startFix` 只把 `validateBrief` 换成 `validateStoredBrief`（并加 import），**后面的代次校验、基准树路径校验、`sddFix` 授权/重试、清空旧结果、创建会话等全部不变**。旧 002 `brief` 因此在当前代次/`sdd` 合法且路径合法时仍可修复；旧 001 无 brief 仍在 `if (!brief …)` 处被拒绝（既有行为）。
- `report` 保持 `validateBrief`：旧形状（只有 `analysis`/`direction`）不再能作为新报告写入；不迁移、不重写已有 brief。
- **客户端门禁** `briefIsCurrent` 必须与 Host 读取兼容一致：新 v2 检查 summary 非空且 ≤300 code point；否则若存在非空旧 `analysis`/`direction`（形状同旧 002）仍判 current（不新增长度上限，保持旧 002 的修复按钮不回归）；路径/候选/sdd 条件与现状相同。`panelActions` 不因 003 改变（`verify_partial` 确认发布、旧 `fixed` 等 001/002 规则保持）。
- **可接受性说明**：模型新报告看到的是唯一合法形状；旧 v1 只是「已存记录读取/授权输入」的兼容分支，不出现在工具 schema/prompt 中，旧字段永不由 003 写入。

### D3. 纯展示模型（FR-004/005/007/008/009）

全部放在 `src/client/pipelineView.ts`，无 React/antd 依赖，Node 可直接 import 测试。

1. **`briefSummary(pipeline): BriefSummaryDisplay`**
   - 返回 `{ summary: string, truncated: boolean, legacy: boolean }`。
   - 优先级：先取 `brief.summary`（字符串，trim 后非空）→ `legacy:false`；否则取旧 `brief.analysis` / `brief.direction` 中 trim 非空的部分，按 `analysis`、`direction` 顺序用中文分号 `；` 拼接 → `legacy:true`；都没有 → 空串（旧 001 无 brief 也返回空）。
   - 防代次花数据：当 `pipeline.analysisId` 与 `brief.analysisId` 都存在且不相等时返回空（真实流程中 `startAnalysis` 整条替换 pipeline，已天然清旧；此谓防御）。
   - **截断规则**：按 code point 裁剪到 **总计不超过 300**——最多取前 299 个 code point 再加 `…`，`truncated:true`；≤300 原样、`truncated:false`。不改写存储、不改变原 brief；`summary` 字段本身已含省略号，UI 直接展示。
   - 只负责文本；不包含 featurePaths/candidates/spec/plan。
2. **`briefFeatures(pipeline): BriefDisplay`**
   - 形状收敛为 `{ features: {path,action,label}[], candidates: string[] }`（**移除** 002 的 `analysis`/`direction` 字段；这是显式迁移，调用方与测试同步改）。
   - 过滤规则不变：features 只保留 path 非空且 action 为 modify/create 的项，label 映射 修改/新建；candidates 只保留非空字符串。此 helper 只做展示映射，是否可见由 `specChangesForDisplay` 决定。
3. **`specChangesForDisplay(pipeline): SpecChangesDisplay`**（新增）
   ```ts
   type SpecChangeStage = 'none' | 'planned' | 'actual' | 'both'
   interface SpecChangesDisplay {
     stage: SpecChangeStage
     planned: BriefFeatureDisplay[]   // 当前 brief.featurePaths
     actual: SddChangeDisplay[]       // 当前 sddChangesForDisplay(pipeline)
     candidates: string[]             // 当前 brief.candidates（仅展示）
     hasChanges: boolean
     changeCount: number              // planned+actual 的不同 path 数（不含 candidates）
   }
   ```
   - **总开关**：`pipeline.sdd?.enabled === true` 才可能有任何数据；否则返回全空 `stage:'none'`（满足「SDD 关闭不显示按钮/区块」；旧 001 无 sdd 同样为空）。
   - `planned` / `candidates` 仅当 `briefIsCurrent(pipeline)` 时取（既有代次/形状门禁）；`actual` 取 `sddChangesForDisplay(pipeline)`（只认当前 `analysisId` + `fixCommit` 的 `sddChanges`，stale 自动为空）。
   - `stage`：无 planned/actual → `none`；只 planned → `planned`；只 actual → `actual`；两者都有 → `both`。**`candidates` 不参与 stage / `hasChanges`**：只有候选、没有计划/实际时不显示入口或区块；有入口时候选作为视图内的独立小节展示。
   - `hasChanges = planned.length > 0 || actual.length > 0`；`changeCount = new Set([...planned,...actual].map(f => f.path)).size`（同一 path 同时出现在计划与实际只计 1；case-sensitive，与路径存值一致）。
   - 计划与实际**不合并、不去重、不互相覆盖**：按两个小节分别渲染，因此同 path 可在两节各出现一次（动作以各自记录为准）。
   - 不做任何额外 fetch/存储写入；全部是存储 pipeline 的同步派生。
4. **`briefIsCurrent`**：在 002 的 sdd/路径/候选约束基础上，按 D2 接受新 summary 或旧 002 字段；其他逻辑与 `panelActions` 不变。

### D4. 卡牌布局（`IssuePanel.tsx`，FR-004/006/010）

以 `hasBrief = Boolean(pipeline.brief)` 分支（现状不变）：

- **新/旧 002 有 brief 的卡**：
  - 顶部状态/版本/会话行不变；`fixSummary`（修复结论文本）仍在其下方详情外；`error` 仍详情外。
  - `<BriefBlock pipeline>`：只渲染一行「**简述：** {briefSummary.summary}」（空串则不渲染该行，仍不报错）；**不出现** feature 路径、候选、规格、计划、长摘要。无合适文字（如手工坏数据）时仍不显示伪造内容。
  - 其下一行两个链接式小按钮：「展开分析详情 / 收起分析详情」与「Spec 改动」。
  - 详情按钮：`useState(false)` 默认收起；`aria-expanded={detailsOpen}`；用 `useId()` 生成 `detailsRegionId` 给 `aria-controls`，展开区域 `id={detailsRegionId}`；文案切换为「收起分析详情」/「展开分析详情」。点击只 `setDetailsOpen(v => !v)`。
  - 展开区域（有数据才显示，不输出空标题）：`pipeline.summary` 长分析（沿用「分析详情：」+ pre-wrap）→ 相关文件 → 步骤 → `<SpecBlock>` → `<PlanBlock>` → **末尾** `<SpecChangesBlock>`（仅 `specChanges.hasChanges`）。
  - **详情外保留**：`sddViolations` 现有红色 `Alert`（在详情按钮之前渲染，位置不变）、`fixSummary`、`fixReport`、`verification`、修复 footer、`error`。`sddViolations` 不因详情折叠而隐藏。
  - 删除原先详情外单独的「SDD 文档变更」块（`IssuePanel.tsx:410-423` 的 `sddChanges` 展示）；实际改动改由详情末尾的小节与「Spec 改动」抽屉承载（两者同源），避免重复入口与信息暴露在折叠外。
- **旧 001 无 brief 的卡**：完全保留现有分支（`open` 摘要 140 字折叠逻辑、files/steps 展开逻辑、SpecBlock/PlanBlock 直接显示、`sddViolations` 可见）。不显示「简述」「展开分析详情」「Spec 改动」。一旦重新分析获得 brief，自动进入新结构。
- 15 秒轮询：`IssuePanel` 用 `issue.id` 作 key，`PipelineBlock` 的 `detailsOpen`/`specOpen` 是组件内 state，正常轮询重渲染不会重置；卡片被筛选移除/重新挂载时才归零（可接受且可预测）。按钮/抽屉不触发 `load` 之外的任何请求，不改变 pipeline/issue 状态。

### D5. 「Spec 改动」入口与只读 Drawer（FR-007/008/009）

- **按钮**：位于 BriefBlock 下方、详情按钮同一行；仅 `specChanges.hasChanges` 时渲染；文案为 `Spec 改动（{changeCount}）`（`changeCount` 为 D3 的不同 path 数；为 0 不渲染按钮）。`type="link"`/`size="small"`，样式与展开详情按钮一致。点击仅 `setSpecOpen(true)`。
- **Drawer vs Modal**：选 **antd `Drawer`**（复用 `SettingsDrawer.tsx` 的 pattern → `Drawer` 已在 bundle，Modal 不带来额外体积；右侧、`width={460}`、`destroyOnHidden`、`placement="right"`）。与 `SettingsDrawer` 一样用 `closable={false}` + 标题栏自绘「关闭」按钮（`aria-label="关闭"`）+ 底部「关闭」按钮，避免依赖内置 × 的点击可靠性；`keyboard` 保留默认（Esc 可关闭）、`maskClosable` 默认、`onClose` 关闭。**只读**：无表单、无 mutation 按钮、无 fetch/POST。
- **内容**：抽屉 body 用与详情相同的 `<SpecChangesBlock changes={specChanges} />` 渲染（同一份派生数据传入）。区块标题「Spec 文档改动」；子节：
  - `planned` 非空 → 「计划改动」：每项 Tag（修改/新建）+ 等宽 `path`；固定说明「计划改动，点击修复后才会写入」；
  - `actual` 非空 → 「实际改动」：每项 Tag + `path` + 文档文件列表（`features[].files`，repo 相对完整路径，换行/可断行；空则「（无文档文件）」）；`created` 保留在显示数据中，不要求额外标记；
  - `candidates` 非空 → 「候选（未确定，非授权目标）」：路径列表，仅展示；绝不混入 planned/actual，也不计入 `changeCount`。
  - 计划与实际同时存在时两节都显示（对照），同 path 可各出现一次，不合并。
- **状态**：`specOpen` 与 `detailsOpen` 独立，打开抽屉不清详情状态、不滚动/刷新页面；Drawer `open={specOpen && specChanges.hasChanges}`（若刷新后数据被清空则自动隐藏，避免展示空层）。关闭只 `setSpecOpen(false)`。全部 state 在 `PipelineBlock` 内，不改 `IssuePanel` 全局状态。
- **新文件** `src/client/SpecChanges.tsx`：导出 `SpecChangesBlock({changes})` 与 `SpecChangesDrawer({open,onClose,changes})`；从 `pipelineView` 只导入类型，从 antd 导入 `Drawer`,`Button`,`Tag`（无新包）。`IssuePanel.tsx` 导入两者并接线。

### D6. 类型与 Host/客户端锚点

| 文件 | 锚点（2026-12-25 a18d155 快照） | 改动 |
| --- | --- | --- |
| `pipelineModel.js` | 常量 106-118；`validateBrief` 172-242；`requireText` 36-50 | 新增 `BRIEF_SUMMARY_MAX_CODE_POINTS=300`、`BRIEF_LEGACY_TEXT_MAX_LENGTH=1000`、code point 计数/裁剪 helper；`validateBrief` 改为严格新 summary 形状；抽出 featurePaths/candidates/sdd 公共校验；新增导出 `validateStoredBrief` |
| `index.js` | import 26-43 | 引入 `validateStoredBrief` |
| `index.js` | `analysisBrief` 2132-2191（brief 说明 2177-2189） | brief 示例/语义/字数/两处 summary 区分；SDD 规则不变 |
| `index.js` | `startFix` 3222-3240（`validateBrief` 调用 3228） | 改用 `validateStoredBrief(brief,{sddEnabled})`；其余校验与授权一行不动 |
| `index.js` | 工具 description 4607、4615；顶层 `summary` 描述 4617；brief schema 4672-4697 | 去掉 analysis/direction；required 改 `['summary','featurePaths']`；补 summary 300 字说明 |
| `index.js` | report 4792-4800；写 brief 4869-4877 | `briefResult.value.summary`；`schemaVersion: 2`；不写 analysis/direction；错误前缀/提示词保持一致 |
| `src/client/types.ts` | `FeatureTarget` 162-166、`AnalysisBrief` 168-177 | `schemaVersion: 1 \| 2`；`summary?`、`analysis?`、`direction?`（注释 v2 新字段 / v1 仅旧记录）；其余字段不变 |
| `src/client/pipelineView.ts` | BRIEF 检查 77-114、`briefFeatures` 116-151、`sddChangesForDisplay` 153-183 | 新 `briefSummary`；`briefFeatures` 形状收敛；`briefIsCurrent` 兼容两形状；新 `specChangesForDisplay` 及类型（新 stage/count） |
| `src/client/IssuePanel.tsx` | import 1-24；`BriefBlock` 258-283；`PipelineBlock` 286-433（详情按钮 359-393、外层 sddChanges 410-423、违规 330-344、fix/verify 424-431、旧 001 分支 394-408） | BriefBlock 只显示简述；详情按钮 `aria-expanded`/`aria-controls`；详情末尾接 SpecChangesBlock；详情外保留 fixSummary/fixReport/verification/sddViolations；移除外层 sddChanges 块；按钮 + state 接线 Drawer；旧 001 分支保持 |
| `src/client/SpecChanges.tsx` | 新增 | `SpecChangesBlock` + `SpecChangesDrawer`（只读，无 fetch） |
| `test/pipeline-model.mjs` | `briefRaw` 1114-1127、`sddVerifiedPipeline` 1129-1156、validateBrief checks 1175-1256 | fixture 迁 summary；新增边界/旧形状/新 `validateStoredBrief` 测试；PR 正文与发布门 fixture 的 brief 字段同步改 summary（行为断言不变） |
| `test/pipeline-view.mjs` | BRIEF fixture 69-77、`pipeline()` 89-103、brief checks 273-366 | fixture 迁 summary/v2；briefSummary/briefFeatures 新形状/specChanges 矩阵/briefIsCurrent 旧 brief；源码契约断言 |
| `test/smoke.mjs` | `runAnalysis` 688-724、`sddBrief` 798-806；直接 brief 调用 977/1020/1047、2559-2571；002 场景 2401+；schema 断言 898-913 | 全部新 shape；断言 `schemaVersion:2`、`summary` trim、无 analysis/direction；新增旧 v1 brief 的修复成功、300/301/emoji 拒绝/接受、prompt/schema 检查；旧 001 场景保持 |
| 文档 | 见 D8 | 实现后按实际验证更新 |
| `dist/client.js` | 仅 `pnpm build` 产物 | 重建，不手改 |

实现时先 `grep` 重新确认行号；上表是当前 HEAD 快照。

### D7. 测试策略（离线、可重复、无新依赖）

**A. `test/pipeline-model.mjs`（纯逻辑）**

- `validateBrief` 新形状：合法 `summary`+featurePaths 通过并 trim；`summary` 缺失/非字符串/空/仅空白/旧形状-only 全部拒绝（错误含 `summary` 或 `300`）；**300 个 ASCII 字符通过、301 拒绝**；**300 个 emoji（`'😀'.repeat(300)`）通过、301 拒绝**（证明按 code point）；内部换行/空白保留且计入；超长不被静默截断；有 summary 时额外旧字段被忽略；插件字段（schemaVersion/analysisId/recordedAt）忽略；featurePaths/candidates 全部原规则（把原 002 brief 测试迁到 summary 并保留）。
- 新增 `validateStoredBrief`：新 v2 通过；**旧 v1 `analysis`+`direction` 在 sdd 开/关约束下均通过且 `legacy:true`**；旧字段为空/超长/仅一字段被拒；新 summary 空/301 被拒；路径/候选规则仍生效；两者都在时 summary 优先；不修改入参。
- `publishGate` / `sddChangesAreCurrent` / 分类/历史等既有 002 测试只更新 `brief` fixture 字段（`analysis/direction` → `summary`）与需要被 `validateStoredBrief` 覆盖的调用；断言语义不变。PR 正文测试保持原断言（实现不改 `buildPullRequestBody`）。

**B. `test/pipeline-view.mjs`（纯派生 + 零依赖源码契约）**

- `briefSummary`：新 summary trim；300 保持 `truncated:false`；301 截为 299+`…`（返回总 code point ≤300、`truncated:true`，emoji 用 code point 计）；旧 002 `analysis`/`direction` 用 `；` 拼接、`legacy:true`；拼接 >300 同样截断；旧 001 无 brief → 空；stale `analysisId` → 空。
- `briefIsCurrent`：新 v2 合法（含 300 字）通过、301/空白拒绝；旧 v1（analysis+direction 非空）通过（旧 002 修复入口不回归）、缺一字段拒绝；原 sdd 开闭/路径/重复/候选边界不变；旧 001 无 brief → false。
- `briefFeatures`：新形状只有 features/candidates，标签映射与过滤不变；空/非法安全。
- `specChangesForDisplay` 表驱动五类 fixture：无数据（空，`stage:none`，`hasChanges:false`，不入 count）、仅计划（planned、stage:planned、count 去重）、仅实际（actual、stage:actual）、计划+实际（both，同 path 不合并、count 去重）、候选（有 planned/actual 时显示、不计 count、不进入 planned/actual；**只有 candidates 时 hasChanges false / stage none / 无入口**）；SDD 关闭 → 全空；stale brief → 无 planned/candidates；stale sddChanges → 无 actual；旧 001 无 brief/sdd 安全空。
- **源码契约**（Node `readFileSync`，不执行 React）：读 `src/client/IssuePanel.tsx` 与 `src/client/SpecChanges.tsx`，断言：
  - `BriefBlock` 使用 `briefSummary`，其函数体内不出现 `briefFeatures(`/`features`/`candidates` 渲染；文案含「简述」；
  - `detailsOpen`/`specOpen` 初值 `useState(false)`；存在 `aria-expanded={detailsOpen}` 与 `aria-controls`；文案 `展开分析详情`/`收起分析详情`；
  - `SpecChangesBlock` 在展开详情区域内、位于 Spec/Plan 之后（源码顺序断言），在 `SpecChangesDrawer` 内也被使用；「Spec 改动」按钮由 `hasChanges` 条件保护；
  - `sddViolations` 的 Alert、`FixReportBlock`、`VerificationBlock` 位于 `detailsOpen ?` 区域之外；`fixSummary` 文本在详情折叠区域外；
  - `SpecChanges.tsx` 内无 `fetch(` / `XHR` / 路由字符串；Drawer 具备 `open`、`onClose`、`closable={false}` 自绘关闭按钮与 `destroyOnHidden`（Esc 依赖 Drawer 默认 keyboard 行为，最终在 quickstart 人工确认）。
  - 注意：这些是防回归的源码结构检查，不替代真实 React 渲染；不添加 jsdom/testing-library。
- `panelActions`/`verificationIsCurrent` 等既有测试不变（`briefIsCurrent` 变动后回归通过）。

**C. `test/smoke.mjs`（集成，临时 git 仓库 + 假会话）**

- `runAnalysis` 默认 brief → `{summary:'…', featurePaths:[], candidates:[]}`；`sddBrief(featurePaths, overrides)` 改为 `{summary:'…', featurePaths, candidates:[], ...overrides}`；所有直接 report 的旧 brief（977/1020/1047/2559-2571 等）改 summary。002 场景里的 `pipeline.brief.analysis/direction` 断言改 `summary`，`schemaVersion === 1` → `=== 2`；prompt 断言补 `summary`/`300`/`Unicode` 等词。
- 新增/强化报告边界（在现有「report 强制 brief；路径/基准树」场景内做小步）：旧形状-only brief 被拒且 `analyzing` 不变；300 字 summary 成功写入（trim 后）、301 字拒绝且不写任何半成品；emoji 300 通过/301 拒绝；写入 `brief.summary` 且 `pipeline.brief` 不含 `analysis`/`direction`，顶层 `pipeline.summary` 仍是长摘要（两处不混）。
- **旧 002 修复兼容**：用现有 harness 种入一条 `status:'analyzed'`、`brief` 为 v1（`schemaVersion:1, analysis, direction`）、含合法 `sdd`/spec/plan/worktree 的记录（或先正常分析后把存储 brief 改为旧形态），调用 `qq_autofix fix` / `startFix`：应成功进入 `fixing`（证明 Host 读取兼容），随后按现有流程收尾；旧记录字段不被改写。旧 001 无 brief 的 `startFix` 仍拒绝、旧展示 helper 不抛错（在 pipeline-view 覆盖）。
- schema 断言：`tool.parameters.properties.brief.required` 为 `['summary','featurePaths']`，`brief.properties` 无 `analysis`/`direction`、有 `summary`；tool description 提及 `summary`/300；与 002 的 `fix_report`/`verify_report`/route/PR 断言全部保持。
- provider/gate 无回归：现有 002 的 SDD 检测、只读证明、门禁、发布门、PR 正文、验证只读测试必须全绿（fixture 仅迁移字段）。`settings-model.mjs` 不改。
- **旧 001 unchanged**：已有 001 测试全保留；可加一个纯/集成断言：无 brief 的旧记录 `panelActions` 不提供修复但可分析、`briefSummary` 空、`specChangesForDisplay` 空。

**D. 质量门与人工验证**：`pnpm test`（全部四脚本）、`pnpm typecheck`、`pnpm build`。真实页面细节（默认折叠、aria 可访问性、点击展开/收起、Esc/遮罩关闭 Drawer、轮询保持 state、旧记录页面）按 [quickstart.md](./quickstart.md) §3 人工验证并记录；未执行前在 STATUS 标「未验证」。

### D8. 文档与构建

- `README.md`：分析步骤描述 → `brief.summary`（1–300 字，结论式），卡牌三块（简述默认可见 / 分析详情默认折叠 / Spec 改动按钮+详情内区块），旧 002 兼容一句。
- `docs/AUTO-FIX.md`：brief 字段改 `summary` 与 300 字限制/语义；新增卡牌展示与「Spec 改动」只读入口（计划 vs 实际、候选仅展示）；旧 001/002 兼容说明；说明 002 的 `analysis/direction` 仅作为旧记录读取兼容。
- `docs/CONFIGURATION.md`：**不加配置字段**；在自动修复说明区补一小段「分析简述与卡牌展示（非配置）」说明 `brief.summary` 300 字与三块布局，指向 AUTO-FIX。
- `docs/DEVELOPMENT.md`：测试计数/构建体积以实际输出更新；补「无 React 渲染依赖，展示由 pipelineView 纯函数 + 源码契约断言覆盖」；说明新 `SpecChanges.tsx` 与 Drawer 复用（bundle 内已有）。
- `docs/STATUS.md`：新增 003 小节（实现/验证、旧 002 修复兼容与旧 001 展示）、更新顶部计数/验证状态/构建体积；真实 UI 未验证项明确列出。002 历史说明保留，并注明 003 起 `brief.summary` 取代 `analysis/direction`（新报告）。
- 验证 `pnpm build` 重新生成 `dist/client.js`；不新增依赖（`package.json`/lockfile 不变）、不新增路由/状态/配置。测试数量在实跑后写实际值（当前基线 154：smoke 69、settings-model 8、pipeline-model 57、pipeline-view 20）；设置字段计数仍 4/7/12。

### D9. 明确不做

不新增/修改 feature 选择或编辑 UI；不改 `publishGate`、`buildPullRequestBody`、`startAnalysis` 状态机、SDD 白名单/历史校验、验证/发布路由；不迁移旧记录、不清理旧 `analysis/direction`；不改 002 的 spec/plan/data-model；不为候选路径新增授权入口；不把 `brief.summary` 用于 PR 正文（PR 正文仍只用现有字段）。不改 `brief.candidates` 产生/校验规则。

## Test Strategy（汇总）

按 D7 执行。最低覆盖对应验收：边界 300/301/emoji（model+smoke）、旧 002 展示与修复（view+smoke）、旧 001 unchanged（view+smoke/source）、详情默认收起/aria/按钮（source 契约+人工）、Spec 区块/trigger 五类数据（view 表驱动+source）、provider/gate/PR 不回归（既有 002 测试全绿）、设置计数 4/7/12（未改）。实现后以 `pnpm test` 实际输出更新文档，不预先写死新数量。

## Risks & Mitigations

- **校验器拆分的误用**：若 `startFix` 忘记换成 `validateStoredBrief`，旧 002 记录修复会立刻被拒；若 `report` 误用宽松校验器，新报告会接受旧形状。缓解：两个函数导出名明确、调用点只有 `index.js:4797`（report 严格）与 `index.js:3228`（startFix stored）、model + smoke 双向测试；实现后用 grep 复核。
- **旧 002 兼容导致客户端/服务端门不一致**：`briefIsCurrent` 必须同时接受新 summary 与旧 v1；`panelActions` 的修复按钮依赖它。用 view 测试覆盖新旧两种形状和边界。
- **源码契约断言不能证明真实渲染**：仓内无 React 渲染依赖；不新增 jsdom/testing-library。缓解：所有可见性/截断/数据源逻辑放纯函数并做穷举测试，TSX 只留映射；typecheck/build 保证编译；quickstart 手工验证真实点击、Esc、轮询。未做前 STATUS 标「未验证」。
- **截断长度歧义**：以「显示文本（含省略号）总 code point ≤300」为准（299+`…`），而不是 300+`…`；用 emoji 测试防止 UTF-16 误算。
- **候选被误当入口/授权**：数据模型明确 `hasChanges` 只看 planned/actual；候选不进 `changeCount`、只在已有入口内显示、永不在 planned/actual；测试覆盖「只有候选 → 无入口」。
- **轮询状态**：展开/抽屉状态留在卡内组件；15s 刷新同一 key 不重置；筛选导致卸载则重置。Drawer 打开条件带 `hasChanges`，数据失效自动隐藏；测试/手工覆盖。
- **bundle 体积**：Drawer 已在 `SettingsDrawer` 的依赖闭包中，不新增包；构建后对比体积并记录。不引入 Modal 以免多一套交互/样式。
- **文档过时**：002 历史文档仍写 analysis/direction；在 003 plan/quickstart/STATUS 说明「003 起新报告用 summary，旧 v1 仅兼容」，并同步当前用户文档；不修改 002 历史产物。
- **真实界面/旧记录**：只能人工验证（quickstart §3）；未执行前不得写「已验证」。
- **用户澄清**：无。spec Assumptions 已覆盖 Drawer/Modal 选择、无 feature 选择 UI、旧 001 不迁移、真实视觉人工验证；本设计未发现需要用户决策的新问题。

## Complexity Tracking

> 无违反宪法的复杂度。新增的只是同一模块内一个严格校验器 + 一个旧记录兼容校验器、`pipelineView.ts` 中两个纯派生函数，以及一个复用现有 antd Drawer 的展示组件；无新依赖、新服务、新存储、新路由。

## 后续修订（2026-12-25，用户反馈 #7）

用户重载后反馈旧 001 记录 #7 仍然很长：它没有 `brief`/`sdd`，只有旧 `summary`、`spec`、`plan`、`fixSummary`、`fixReport`、`verification`。据此对前文作以下覆盖性修订（详见 `spec.md` 的 FR-004/005/006/010、SC-002/004）：

- 旧 001 无 `brief` 的卡牌也使用统一紧凑布局：简述由旧 `pipeline.summary` 在显示层截取 ≤300 code point；没有 summary 不伪造简述；旧 summary/files/steps/spec/plan 进入默认折叠的分析详情。
- `fixSummary` / `fixReport` / `verification` 不再常显：放入独立于分析详情、默认折叠的「修复与验证详情」区（仍不属于分析详情）；`sddViolations`、`pipeline.error`、分支/提交/PR 短元数据保持可见。
- 不改变存储、`briefIsCurrent`、旧 002 修复入口、API/路由、状态机、SDD 授权与发布门。
- 本节覆盖前文「旧 001 保持旧布局」「fixSummary/fixReport/verification 始终在折叠外」的实现描述；后续任务见 `tasks.md` T036–T041。
