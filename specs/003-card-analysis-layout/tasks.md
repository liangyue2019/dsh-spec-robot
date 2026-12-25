# Tasks: 问题卡牌分析区优化（简述 / 分析详情 / Spec 改动）

**Feature**: `003-card-analysis-layout` | **Branch**: `003-card-analysis-layout` | **基线**: `a18d155`

**Input**: [spec.md](./spec.md)、[plan.md](./plan.md)、[research.md](./research.md)、[data-model.md](./data-model.md)、[quickstart.md](./quickstart.md)、[contracts/003-contract.md](./contracts/003-contract.md)

**Tests**: FR-012 与 SC-005 明确要求离线测试覆盖，因此测试任务是必需交付物。全部新增测试必须离线、可重复（临时本地 git 仓库、假 `sessionController`/`whenIdle`/`fetch`，不访问真实 QQ、LLM、GitHub 或公网）。仓内没有 React 渲染器/jsdom/testing-library/react-renderer 测试依赖：纯展示派生放 `src/client/pipelineView.ts` 并做 Node 单测，UI 结构用 Node `readFileSync` 源码契约断言，真实页面行为按 [quickstart.md](./quickstart.md) §3 人工验证；不得为此新增渲染器/测试依赖。真实环境验证单列于最后，未执行前不得勾选或写成「已验证」。

**注意**: 行号以 `a18d155` 为准，实现时以函数名重新定位。字段、枚举、长度与校验约束以 [data-model.md](./data-model.md) 及 [contracts/003-contract.md](./contracts/003-contract.md) 为准；下列任务引用 `Entity.field`，不重复抄写边界值。每个任务开始前先重新确认文件现状，避免按旧行号操作。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可并行（不同文件，且不依赖未完成任务）；同一文件的任务必须顺序执行
- **[Story]**: 仅用户故事阶段使用（US1 / US2 / US3）；Setup / Foundational / Polish 不带
- 每个任务都写明确切文件路径
- 所有任务初始均未勾选；只有实际完成并取得证据后才改为 `[x]`

## Path Conventions

- **Host（仓库根）**: `index.js`、`pipelineModel.js`
- **Client**: `src/client/types.ts`、`src/client/pipelineView.ts`、`src/client/IssuePanel.tsx`、新增 `src/client/SpecChanges.tsx`
- **Tests**: `test/pipeline-model.mjs`、`test/pipeline-view.mjs`、`test/smoke.mjs`（`test/settings-model.mjs` 不改）
- **Docs**: `docs/AUTO-FIX.md`、`docs/CONFIGURATION.md`、`docs/DEVELOPMENT.md`、`docs/STATUS.md`、`README.md`
- **Build**: `dist/client.js` 只能由 `pnpm build` 生成
- **运行数据**: `$DSH_HOME/pm-bot/issues.json`；手动验证只操作备份或副本，不写入仓库

**实现允许改动**: `index.js`、`pipelineModel.js`、`src/client/{types,pipelineView,IssuePanel}.ts(x)`、新增 `src/client/SpecChanges.tsx`、`test/{pipeline-model,pipeline-view,smoke}.mjs`、`docs/{AUTO-FIX,CONFIGURATION,DEVELOPMENT,STATUS}.md`、`README.md`、由 `pnpm build` 生成的 `dist/client.js` 与本任务清单。**不得改** `spec.md`、`plan.md`、`research.md`、`data-model.md`、`contracts/`、`quickstart.md`、`checklists/`、002 历史产物、`package.json`、`pnpm-lock.yaml`、`build.mjs`、`vite.config.mjs`、`test/settings-model.mjs`；不得新增依赖、HTTP 路由、配置字段、pipeline 状态，不得改鉴权、状态机、SDD 授权/路径/文件保护/发布门或 PR 正文。提交与 PR 由 lead 决定，实现任务只保持工作树可审阅。

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: 确认干净基线与质量门，重新定位不可变边界和实现锚点。本功能不初始化新项目、不新增依赖或配置。

- [x] T001 在仓库根确认当前分支为 `003-card-analysis-layout`、HEAD 为 `a18d155`（或 lead 指定基线）且工作区无无关改动；运行 `pnpm test`、`pnpm typecheck`、`pnpm build`，记录 `test/{smoke,settings-model,pipeline-model,pipeline-view}.mjs` 四个脚本的实际条数/结果与 `dist/client.js` 体积（文档当前基线为 154 条、约 597 KiB），仅供后续 `docs/STATUS.md`、`docs/DEVELOPMENT.md` 按实测更新；不修改业务文件。
- [x] T002 [P] 核对不可变边界与实现锚点：确认 `package.json`、`pnpm-lock.yaml`、`build.mjs`、`vite.config.mjs` 不应为本功能产生改动，`pnpm test` 仍覆盖 `test/{smoke,settings-model,pipeline-model,pipeline-view}.mjs` 且无 jsdom/testing-library/react-renderer 依赖；在 `index.js`（`analysisBrief`、`qq_issue_pipeline` 工具定义、`action='report'` 校验/写入、`startFix` 的 `validateBrief` 调用点）、`pipelineModel.js`（`validateBrief`/`requireText`）、`src/client/{types,pipelineView,IssuePanel}.ts(x)` 与 `test/{pipeline-model,pipeline-view,smoke}.mjs` 中 grep 重新确认 plan D6 的锚点/行号和现有 `SettingsDrawer` 的 Drawer 用法；只读不改。

**Checkpoint**: 已知基线测试结果、构建体积与文件边界；无依赖/构建配置变更。

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: 所有用户故事共用的数据形状与校验契约：新报告的严格 `validateBrief`、已存记录的兼容 `validateStoredBrief`、客户端 `AnalysisBrief` 类型。先固定字段与校验边界，再进入各故事。

**⚠️ CRITICAL**: 在完成本阶段前不要开始用户故事实现。

### Implementation for Foundational

- [x] T003 [P] 在 `pipelineModel.js` 中按 [data-model.md](./data-model.md) §2.1 实现新报告的严格校验：新增 300 code point/旧记录长度的命名常量与 code point 计数 helper（避免用 `String.length` 代替；字数与 `trim` 规则引用 `AnalysisBriefV2.summary`，`featurePaths`/`candidates` 的必填/类型/数量/去重/开闭约束引用 `AnalysisBriefV2.featurePaths`、`AnalysisBriefV2.candidates`，每项沿用 `FeatureTarget.path`/`FeatureTarget.action` 规则）；把 `validateBrief` 改为只接受含合法 `summary` 的新形状，旧 `analysis`/`direction`-only 形状拒绝并给出「旧格式 analysis/direction 已不再接受」可读错误，合法 summary 同时带旧字段按未知字段忽略；返回 `{ ok, value?: { summary, featurePaths, candidates }, errors }`，一次列出全部错误、不读取插件字段（`schemaVersion`/`analysisId`/`recordedAt`）、不修改入参、超长绝不静默截断。把 featurePaths/candidates/SDD 开闭校验抽成内部共享 helper 供 T005 复用，避免两套路径规则漂移；保留 002 的现有错误语义。
- [x] T004 [P] 在 `src/client/types.ts` 更新 `AnalysisBrief`：`schemaVersion` 改为 `1 | 2`，`summary?` 为 v2 新字段，`analysis?`/`direction?` 仅标注为旧 v1 记录读取兼容，`analysisId`/`featurePaths`/`candidates`/`recordedAt` 形状不变（字段以 [data-model.md](./data-model.md) §1.4 的 `AnalysisBrief.schemaVersion`、`AnalysisBrief.summary`、`AnalysisBrief.analysis`、`AnalysisBrief.direction`、`AnalysisBrief.analysisId`、`AnalysisBrief.featurePaths`、`AnalysisBrief.candidates`、`AnalysisBrief.recordedAt` 为准）；不新增运行时逻辑、不改其他类型。
- [x] T005 在 `pipelineModel.js` 中新增并导出 `validateStoredBrief(brief, { sddEnabled })`：按 [data-model.md](./data-model.md) §2.2 接受新 v2 `summary` 形状（合法非空且满足 `AnalysisBriefV2.summary`）或旧 v1 `analysis` + `direction` 形状（沿用 002 原 `AnalysisBriefV1.analysis`/`AnalysisBriefV1.direction` 长度/非空规则，不依赖 `AnalysisBriefV1.schemaVersion` 或 `analysisId` 判定），有可用 summary 时按新形状优先、不回退旧字段，两条路径都复用 T003 的 featurePaths/candidates/SDD 校验；返回 `{ ok, value?: { legacy, summary?, analysis?, direction?, featurePaths, candidates }, errors }`，失败一次列出全部错误、不修改入参、不写回。保留旧 `AnalysisBriefV1.schemaVersion`/`recordedAt` 等原值不迁移；新旧形状都无效时给出可读错误；不从该函数读取环境或 git。

**Checkpoint**: 客户端 `AnalysisBrief` 类型、严格 `validateBrief` 与兼容 `validateStoredBrief` 就绪；旧 001 类型与调用不受影响。对应测试在 US1 补齐。

---

## Phase 3: User Story 1 - 简述只保留 300 字内的结论 (Priority: P1) 🎯 MVP

**Goal**: 新分析只提交并存储 `brief.summary`（v2），分析提示词与工具 schema 同步；旧 002 记录显示兼容简述且仍可修复，旧 001 无 brief 保持原布局；卡牌默认只显示简述（不混入 feature 路径/候选/长详情）。

**Independent Test**: `node test/pipeline-model.mjs`（`validateBrief`/`validateStoredBrief` 的 300/301/emoji/空/仅空白/legacy 用例）+ `node test/pipeline-view.mjs`（`briefSummary`/`briefFeatures`/`briefIsCurrent`/`panelActions` 与 `BriefBlock` 源码契约）+ `node test/smoke.mjs`（report 边界、v2 写入、schema/prompt、旧 002 修复成功、旧 001 拒绝、既有门禁回归）；全部使用临时本地 git 仓库与假会话。

### Tests for User Story 1

- [x] T006 [P] [US1] 在 `test/pipeline-model.mjs` 更新 `briefRaw`、`sddVerifiedPipeline` 等 fixture 为 `brief.summary` 形状（只迁字段，不改其他断言语义），并重写/补齐 `validateBrief` 用例（先红）：按 [data-model.md](./data-model.md) §2.1 覆盖合法 summary 通过并 trim、内部换行/空白保留；缺失/非字符串/空字符串/仅空白/仅旧 `analysis`+`direction` 被拒且错误含 `summary`/旧格式说明；300 个 ASCII 字符通过、301 拒绝且错误含「简述最多 300 字」与当前字数；300 个 emoji 通过、301 拒绝（证明按 code point 而非 UTF-16）；超长不被静默截断；有合法 summary 时 raw 的旧字段被忽略、raw 插件字段被忽略；原有 featurePaths/candidates/8 条上限/重复/路径语法/SDD 开闭约束全部保留。新增 `validateStoredBrief` 用例：新 v2 通过（`legacy:false`）、旧 v1 `analysis`+`direction` 通过（`legacy:true`，不依赖 `schemaVersion`）、旧字段缺失/空/仅空白/各超 1000 UTF-16 码元被拒、空/301 summary 被拒、新旧并存时 summary 优先、路径/候选/SDD 规则仍生效、输入对象不被修改；`publishGate`/`buildPullRequestBody` 等既有 002 测试只迁移 brief fixture，输出断言保持不变。
- [x] T007 [P] [US1] 在 `test/pipeline-view.mjs` 把 `BRIEF`/`pipeline()` 等 fixture 迁到 v2 `summary`，并更新/新增纯函数用例（先红）：`briefSummary` 按 [data-model.md](./data-model.md) §1.5 覆盖新 summary trim、新 summary 与旧字段并存时 summary 优先、`BriefSummaryDisplay.truncated` 在 300 字时 false、301 字时为 299 code point + `…` 且总长不超过 `BriefSummaryDisplay.summary` 约束、300 个 emoji 仍按 code point 截断、旧 `analysis`+`direction` 以 `；` 拼接且 `BriefSummaryDisplay.legacy:true`、旧拼接近/超过 300 字时同样截断、旧 001 无 brief 返回空、stale `analysisId` 返回空、不修改入参；`briefFeatures` 返回只有 `features`/`candidates`（无 `analysis`/`direction`），`BriefFeatureDisplay.path`/`.action`/`.label` 映射与过滤不变、空/非法数据安全；`briefIsCurrent` 按 §2.4 接受合法 v2 summary（含 300 字）和旧 v1 `analysis`+`direction`（不新增长度上限），拒绝缺失/空白 summary、301 summary、旧 shape 缺一字段，并保留原 sdd 开闭/路径/重复/候选约束与旧 001 无 brief 返回 false；`panelActions` 验证旧 002 的 `analyzed`/`fix_failed`/`verify_failed` 仍提供 fix、旧 001 无 brief 不提供 fix、`verify_partial` 确认发布与 `autofixReady=false` 规则不变。
- [x] T008 [US1] 在 `test/pipeline-view.mjs` 追加 `src/client/IssuePanel.tsx` 的 `BriefBlock` 源码契约断言（Node `readFileSync`，不执行 React/TSX，不引入渲染器）：`BriefBlock` 调用 `briefSummary` 并只渲染 `BriefSummaryDisplay.summary`（非空时显示「简述」标签、pre-wrap），其函数体不引用 `briefFeatures(`，不渲染 `featurePaths`/`candidates`/spec/plan/长 `pipeline.summary`；`hasBrief` 的旧 002/新卡分支保留既有详情按钮，`!hasBrief` 旧 001 分支仍保留 140 字摘要与 `open`/files/steps/spec/plan 展示且不显示「简述」；确认 `package.json` 未新增 jsdom/testing-library/react-renderer/react-dom 测试依赖。
- [x] T009 [US1] 在 `test/smoke.mjs` 更新所有新报告 fixture/调用到 `brief.summary`：`runAnalysis` 默认 brief、`sddBrief(featurePaths, overrides)` 改为 `{ summary, featurePaths, candidates: [], ...overrides }`、所有直接 `qq_issue_pipeline action=report` 的 `brief`（包括原先写 `analysis:`/`direction:` 的固定记录与 002 场景，约 977/1020/1047/2559-2571 行附近）全部迁移；同步 002 断言为 `brief.schemaVersion === 2`、`brief.summary`、`pipeline.brief` 无 `analysis`/`direction`、顶层 `pipeline.summary` 仍是长分析摘要；保留临时 git harness、假 sessionController/whenIdle/fetch 与既有 001/002 断言语义，不把 T010 新增的旧 v1 兼容 fixture 当成新报告改写。
- [x] T010 [US1] 在 `test/smoke.mjs` 追加（先红）报告契约与旧记录兼容场景：旧形状-only `{analysis,direction}` 新报告被拒且状态仍 `analyzing`、不写 `brief`/`spec`/`plan` 半成品；合法 summary 成功并 trim 落库、写入完整 v2 `brief`（`schemaVersion:2`/当前 `analysisId`/`summary`/`featurePaths`/`candidates`/`recordedAt`，无 `analysis`/`direction`），顶层 `summary/files/steps` 仍按长分析语义写入；300 字符/301 字符与 300 emoji/301 emoji 的成功/拒绝边界（与 model 层双保险）；工具 schema 断言 `brief.properties` 有 `summary`、无 `analysis`/`direction`、`required` 为 `['summary','featurePaths']`、无 `maxLength:300`，工具/action/顶层 `summary` 描述明确「较长分析摘要」与「brief.summary 简述」及 300 code point 语义；分析 prompt 断言含 summary/300/code point/根因或优化方向/不复述验收标准等语义及现有 SDD 只读规则；旧 002 v1 记录（合法 `sdd`/`spec`/`plan`/`baseSha`/worktree 且 `brief` 仅 `analysis`+`direction`）调用 `qq_autofix fix`/`startFix` 成功进入 `fixing`，旧 brief 字段不被改写，随后现有修复/验证流程可收尾；旧 001 无 brief 的 fix 仍被拒；`test/settings-model.mjs` 的 4/7/12 与 002 发布门/PR 正文/验证测试不回归。

### Implementation for User Story 1

- [x] T011 [US1] 在 `index.js` 的 `analysisBrief(issue, ref, worktree, sdd)` 中按 [contracts/003-contract.md](./contracts/003-contract.md) C2 与 [research.md](./research.md) R10 更新提示词：brief 示例/结构只含 `summary`/`featurePaths`/`candidates`（SDD 开/关两种，不含 `analysis`/`direction`）；要求 `brief.summary` trim 后满足 `data-model.md` §2.1 的 `AnalysisBriefV2.summary` 约束（用文字说明 1–300 个 Unicode code point、超长先压缩后重报、服务端不截断）；bug 写根因/疑似根因或影响（可带置信度）、优化写优化方向/目标，不复制验收标准/完整文件清单/长实现步骤；明确区分工具顶层 `summary`（较长分析摘要，进入分析详情）与 `brief.summary`（卡牌简述）；保留现有 SDD 只读查看/路径规则/候选仅展示/无法确定用 fail/禁止执行脚本与写入、不可信资料、`files`/`steps`/`spec`/`plan` 要求。
- [x] T012 [US1] 在 `index.js` 的 `qq_issue_pipeline` 工具定义中按 [data-model.md](./data-model.md) §2.1 与契约 C1 更新 `brief` schema：新增 `summary` 属性并说明 code point 上限与语义，删除 `analysis`/`direction` 属性与必填，`required` 改为 `['summary','featurePaths']`，不写 JSON Schema `maxLength:300`；保留 `featurePaths`/`candidates` 子 schema 与顶层 required；更新工具 description/action description（report 必须带合法 brief.summary，≤300 code point）与顶层 `summary` 属性描述（较长分析摘要，进入分析详情，不是 brief.summary）；不改 `fail`/`fix_report`/`verify_report` 的 schema/语义。
- [x] T013 [US1] 在 `index.js` 的 `qq_issue_pipeline` `action='report'` 成功写入处按 [data-model.md](./data-model.md) §1.2、§2.3 写入 v2 `brief`：`AnalysisBriefV2.schemaVersion=2`、当前 `analysisId`、`summary: briefResult.value.summary`、已校验的 `featurePaths`/`candidates`、`recordedAt`，不再写 `analysis`/`direction`；`validateBrief` 保持严格入口，错误前缀/一次列出错误、SDD 上下文/基准树/只读快照/代次复查、`status:'analyzed'`、issue `open→doing`、`analysisWorkspaceCheck` 与顶层 `summary/files/steps/spec/plan` 写入均不变，校验失败不写任何字段。
- [x] T014 [US1] 在 `index.js` 文件顶部 import `validateStoredBrief`，并在 `startFix` 把 `validateBrief(brief, { sddEnabled })` 仅替换为 `validateStoredBrief(brief, { sddEnabled })`；`startFix` 其余一字不改：`brief.analysisId === pipeline.analysisId`、`sdd`/baseSha 匹配、`validateFeaturePathsAgainstBase`、create 重试 `sddFix` 授权、清空旧 `sddChanges`/`sddViolations`/修复与验证结果、状态转移、会话/分支创建全部保留；`report` 仍调用严格 `validateBrief`，旧 001 无 brief 仍按既有 `if (!brief …)` 拒绝。
- [x] T015 [P] [US1] 在 `src/client/pipelineView.ts` 按 [data-model.md](./data-model.md) §1.5、§2.4 与契约 C4 实现：新增并导出 `BriefSummaryDisplay`（`BriefSummaryDisplay.summary`/`.truncated`/`.legacy`）和 `briefSummary(pipeline)`，优先非空 `brief.summary`（trim），否则把旧 `analysis`/`direction` 的非空 trim 片段按顺序用 `；` 拼接并标 legacy，显示文本按 `Array.from` code point 裁到 §1.5 上限（超长取前 299 + `…`），`pipeline.analysisId` 与 `brief.analysisId` 都有且不等时返回空，空/缺字段/旧 001 安全返回空且不修改入参、不读取 featurePaths/candidates；把 `BriefDisplay`/`briefFeatures` 收敛为 `{ features, candidates }`（`BriefFeatureDisplay.path`/`.action`/`.label` 过滤与映射不变，不再返回 `analysis`/`direction`）；更新 `briefIsCurrent` 文本门禁：合法非空 ≤300 code point 的 `AnalysisBrief.summary` 通过，否则旧 `AnalysisBrief.analysis`+`AnalysisBrief.direction` 都 trim 非空也通过（不新增长度上限），否则 false，其余 sdd/路径/候选/代次检查与 `panelActions` 逻辑不变。保持该文件无 React/antd/IO 依赖。
- [x] T016 [US1] 在 `src/client/IssuePanel.tsx` 重写 `BriefBlock`：只调用 `briefSummary`，仅当 `BriefSummaryDisplay.summary` 非空时渲染「简述：」与 `whiteSpace: 'pre-wrap'` 文本；不渲染 `featurePaths`/`candidates`/spec/plan/长 `pipeline.summary`，移除对 `briefFeatures` 的调用；`hasBrief` 新/旧 002 卡分支与新卡原有详情入口保留（供 US2 增强），`!hasBrief` 旧 001 分支完全保留（旧 140 字摘要折叠、`open`/files/steps/spec/plan 展示，不显示新「简述」）；不新增请求、状态写入或后端动作。

**Checkpoint**: `node test/pipeline-model.mjs`、`node test/pipeline-view.mjs`、`node test/smoke.mjs` 的 US1 用例通过；`pnpm typecheck` 通过。新报告只接受并写出 v2 summary，旧 002 仍可读/可修复，旧 001 仍保持旧展示且不可修复。

---

## Phase 4: User Story 2 - 分析详情默认收起、按需展开 (Priority: P2)

**Goal**: 有 brief 的卡默认只显示简述与操作入口；「展开分析详情/收起分析详情」默认折叠并暴露可访问的展开状态，展开后按数据有选择地显示长摘要、文件、步骤、spec、plan；`sddViolations`、修复/验证结果等始终留在详情外；旧 001 无 brief 分支不动。Spec 改动区块/按钮由 US3 在同一详情区域末尾和按钮行补齐。

**Independent Test**: `node test/pipeline-view.mjs` 的源码契约断言（默认 `useState(false)`、`aria-expanded`/`aria-controls`、按钮文案、详情仅展开时出现、空数据不渲染标题、折叠外区块/旧 001 分支）+ `pnpm typecheck`；真实点击/屏幕阅读状态按 quickstart §3.A 人工。源码断言不替代真实渲染。

### Tests for User Story 2

- [x] T017 [P] [US2] 在 `test/pipeline-view.mjs` 追加对 `src/client/IssuePanel.tsx` 的源码契约断言（先红，Node `readFileSync`，不 import React/JSX、不新增渲染器依赖）：`PipelineBlock` 的 `detailsOpen` 初值为 `useState(false)`，存在按钮文案 `展开分析详情`/`收起分析详情`、`aria-expanded={detailsOpen}`、`aria-controls` 与 `useId` 生成的区域 id；详情内容仅在 `detailsOpen ?` 区域出现，包含长 `pipeline.summary`（「分析详情：」+ pre-wrap）、相关文件、步骤、`SpecBlock`、`PlanBlock`，且以条件保护避免空标题；`sddViolations` 红色 `Alert`、`fixSummary` 文本、`error`、修复 footer、`FixReportBlock`、`VerificationBlock` 均在详情条件区域之外；`hasBrief` 的旧 001 分支保持原样；确认 `IssuePanel.tsx` 现有 `fetch(` 调用点不增加且 `package.json` 未新增渲染器/测试依赖。

### Implementation for User Story 2

- [x] T018 [US2] 在 `src/client/IssuePanel.tsx` 的 `PipelineBlock` 中引入 `useId()` 生成 `detailsRegionId`，为详情按钮加 `aria-expanded={detailsOpen}` 与 `aria-controls={detailsRegionId}`，为展开区域加 `id={detailsRegionId}`；保持 `detailsOpen` 初值 `useState(false)` 与「展开分析详情／收起分析详情」文案切换，点击只切换本地 state，不新增网络/后端动作；保持 `detailsOpen`/`specOpen`（US3 引入）状态归属 `PipelineBlock` 内，15 秒轮询同一 `IssueCard` key 不重置。
- [x] T019 [US2] 在 `src/client/IssuePanel.tsx` 整理详情渲染：默认收起，点击展开后依次显示长分析 `pipeline.summary`（「分析详情：」+ pre-wrap）、相关文件、步骤、`SpecBlock`、`PlanBlock`，只有对应数据存在时才显示，不输出空标题；`fixSummary`、`error`、`sddViolations` Alert、修复 footer、`FixReportBlock`、`VerificationBlock` 明确留在 `detailsOpen` 条件区域外；旧 001 `!hasBrief` 分支保持旧摘要 140 字/`open`/files/steps/spec/plan 行为，不出现新详情按钮或「简述」；不改变 `panelActions` 派生或修复/验证按钮请求。此时暂保留既有外层 SDD 变更展示，待 T024 迁移到 US3 的详情末尾/ Drawer。

**Checkpoint**: US2 源码契约通过；`pnpm typecheck` 通过。有 brief 的卡默认收起、可访问展开状态与详情外独立区域均被锁定；旧 001 分支与既有外层 SDD 展示不回归。

---

## Phase 5: User Story 3 - Spec 文档改动目录可单独查看 (Priority: P3)

**Goal**: 由当前 `brief.featurePaths`（计划）和当前 `sddChanges`（实际）派生统一只读 `SpecChangesDisplay`；详情末尾与「Spec 改动」按钮打开的只读 Drawer 共用同一 `SpecChangesBlock`，区分 planned/actual、展示实际文档文件、候选只读展示；按钮仅在有 planned/actual 时出现且不计候选；移除旧外层 SDD 变更块；Drawer 有可访问关闭按钮与 Esc/遮罩关闭，不发起请求；`sddViolations`/fix/verification 仍在折叠外。

**Independent Test**: `node test/pipeline-view.mjs` 的 `specChangesForDisplay` 表驱动用例（无数据/仅 planned/仅 actual/planned+actual/candidates/SDD 关闭/stale/旧 001）+ `SpecChanges.tsx`/`IssuePanel.tsx` 源码契约（Block+Drawer、按钮条件、区块位置、旧外层块删除、只读无 fetch、关闭/aria）；`pnpm typecheck`；真实 Drawer/点击/关闭/轮询按 quickstart §3.B 人工。

### Tests for User Story 3

- [x] T020 [P] [US3] 在 `test/pipeline-view.mjs` 追加 `specChangesForDisplay` 表驱动用例与 UI 源码契约（先红，Node `readFileSync`，不执行 React）。纯函数按 [data-model.md](./data-model.md) §1.6、§3 与契约 C4：无数据、仅 planned、仅 actual、planned+actual（同 path 不合并）、有 candidates、只有 candidates、SDD 关闭、stale brief、stale sddChanges、旧 001 无 brief/sdd；断言 `SpecChangesDisplay.stage`/`.planned`/`.actual`/`.candidates`/`.hasChanges`/`.changeCount`（候选不算、计划+实际同 path 只计一次、候选不进入 planned/actual、只有候选 `hasChanges:false` 无入口）；`BriefFeatureDisplay` 与 `SddChangeDisplay.files` 映射保持；不修改入参。源码契约：`src/client/SpecChanges.tsx` 导出 `SpecChangesBlock`/`SpecChangesDrawer`，接受 `changes`/`open`/`onClose`，Drawer 使用 `placement="right"`、`width={460}`、`destroyOnHidden`、`closable={false}`、自绘 `aria-label="关闭"` 按钮、底部「关闭」、默认 keyboard（未显式禁用 Esc）、`SpecChangesBlock` 在 Drawer 内复用；文件无 `fetch(`/`XMLHttpRequest`/`EventSource`/路由字符串/表单/保存/修复/提交按钮，不读取 brief 原始文本；`src/client/IssuePanel.tsx` 有 `specChangesForDisplay`、`specOpen` 初值 `useState(false)`、受 `hasChanges` 保护的「Spec 改动（」按钮并与详情按钮同一行、`SpecChangesDrawer open={specOpen && specChanges.hasChanges}`、`SpecChangesBlock changes={specChanges}` 位于详情条件内且在 `SpecBlock`/`PlanBlock` 之后、旧外层「SDD 文档变更」块已删除、旧 001 分支不变、`fetch(` 调用数不增加。

### Implementation for User Story 3

- [x] T021 [P] [US3] 在 `src/client/pipelineView.ts` 按 [data-model.md](./data-model.md) §1.6 与契约 C4 新增并导出 `SpecChangeStage`、`SpecChangesDisplay` 与 `specChangesForDisplay(pipeline)`：`pipeline.sdd?.enabled !== true` 时返回 `{stage:'none', planned:[], actual:[], candidates:[], hasChanges:false, changeCount:0}`；仅当 `briefIsCurrent(pipeline)` 时经 `briefFeatures` 取 `planned`/`candidates`；`actual` 复用 `sddChangesForDisplay(pipeline)`；`SpecChangesDisplay.stage` 按无/仅 planned/仅 actual/两者都有派生；`SpecChangesDisplay.hasChanges` 只看 planned/actual 非空；`SpecChangesDisplay.changeCount` 用 planned+actual 的不同 `path` 数（不含 candidates、同 path 去重）；planned/actual 不合并/不互相覆盖；全部同步派生、无 fetch/写入/React/IO、不修改入参。
- [x] T022 [US3] 新建 `src/client/SpecChanges.tsx`，按契约 C5.3 与 [data-model.md](./data-model.md) §1.6、§3 导出 `SpecChangesBlock({ changes })` 与 `SpecChangesDrawer({ open, onClose, changes })`：只从 `pipelineView` 导入类型，从 antd 导入 `Drawer`/`Button`/`Tag`（不新增依赖）；Block 标题「Spec 文档改动」，仅在对应的 `SpecChangesDisplay.actual`/`.planned`/`.candidates` 非空时渲染「计划改动」（Tag 修改/新建 + path + 固定提示「计划改动，点击修复后才会写入」）、「实际改动」（Tag + path + `SddChangeDisplay.files`，空显示「（无文档文件）」）、「候选（未确定，非授权目标）」（路径列表），无数据不渲染空小节；Drawer 标题「Spec 改动」，`placement="right"`、`width={460}`、`destroyOnHidden`、`closable={false}`，标题栏自绘关闭按钮 `aria-label="关闭"` 与底部「关闭」按钮，`onClose` 只关闭，保留默认 `keyboard`（Esc）与遮罩关闭行为，Block 在 Drawer body 复用；完全只读，无 fetch/XHR/EventSource/表单/保存/修复/提交/状态写入，不直接读取 brief 原文。
- [x] T023 [US3] 在 `src/client/IssuePanel.tsx` 接入 Spec 改动入口：从 `./SpecChanges` 导入 `SpecChangesBlock`/`SpecChangesDrawer`，用 `specChangesForDisplay(pipeline)` 得到 `specChanges`，新增 `specOpen`（`useState(false)`）；在 `hasBrief` 分支的 `BriefBlock` 下方、详情按钮同一行渲染链接式「Spec 改动（{specChanges.changeCount}）」按钮，仅 `specChanges.hasChanges` 为真时渲染，点击只 `setSpecOpen(true)`；渲染 `SpecChangesDrawer open={specOpen && specChanges.hasChanges} onClose={() => setSpecOpen(false)} changes={specChanges}`；打开/关闭 Drawer 不改 `detailsOpen`、不刷新、不发起请求或改 pipeline；此任务先保留既有外层 SDD 变更展示与它依赖的 `sddChangesForDisplay` 调用。
- [x] T024 [US3] 在 `src/client/IssuePanel.tsx` 把 `SpecChangesBlock changes={specChanges}` 放到 `detailsOpen` 展开区域末尾（长分析/相关文件/步骤/`SpecBlock`/`PlanBlock` 之后），仅 `specChanges.hasChanges` 时渲染，并与 Drawer 使用同一份 `specChanges`；删除原先详情外的「SDD 文档变更」块及其旧 `sddChanges` 渲染，并移除不再使用的 `sddChangesForDisplay` 导入（以 typecheck 为准）；确认 `sddViolations` 的红色 `Alert`、`fixSummary`、`error`、修复 footer、`FixReportBlock`、`VerificationBlock` 仍在折叠条件之外，旧 001 `!hasBrief` 分支完全不变，所有按钮动作/请求参数/流水线状态不受本展示层影响。

**Checkpoint**: US3 纯函数与源码契约通过；`pnpm typecheck` 通过。仅 planned/仅 actual/both/只有 candidates/SDD 关闭等矩阵在 UI 数据源与源码结构上被锁定；旧外层 SDD 变更块不再存在。

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: 质量门、真实构建产物、文档真实性与真实页面人工验证边界。真实环境任务不得用假会话结果冒充已验证。

- [x] T025 运行 `pnpm test`（`test/smoke.mjs`、`test/settings-model.mjs`、`test/pipeline-model.mjs`、`test/pipeline-view.mjs` 全部通过）与 `pnpm typecheck`；记录四个脚本的实际通过条数/总数与命令结果（不得照抄基线 154），修复发现的问题后从头重跑；确认 `test/settings-model.mjs` 未改动且字段计数仍为 4/7/12，001/002 的 SDD 门、只读证明、验证、发布门与 PR 正文断言全部通过，无网络/真实会话依赖。
- [x] T026 运行 `pnpm build`，由 `build.mjs` 从 `src/` 重新生成 `dist/client.js`（不得手改、不得改 `build.mjs`/`vite.config.mjs`）；确认两道构建守卫通过、无 `process.env` 残留、React 仍走已声明 external、无新依赖/未声明 external、`dist/client.js` 有与 `src/` 对应的变化并记录新体积；不保留或提交 `dist/vite/`、`dist/client.bundle.cjs` 等中间产物；确认 `package.json`/`pnpm-lock.yaml` 未变。
- [x] T027 [P] 更新 `README.md` 与 `docs/AUTO-FIX.md`：把 002 的当前描述改为 003 事实——新分析 `brief.summary`（1–300 字结论式：bug 根因/疑似根因或影响，优化方向/目标）、三块卡牌（简述默认可见/分析详情默认折叠且含长摘要文件步骤规格计划/Spec 改动按钮+详情末尾区块+只读 Drawer）、planned 与 actual 区分及「计划改动，点击修复后才会写入」、候选仅展示未确定不授权不计入口、`sddViolations`/fixSummary/fixReport/verification 仍在详情外、旧 002 v1 `analysis`/`direction` 仅兼容读取且不迁移仍可修复、旧 001 无 brief 保持旧布局不可修复需重新分析、PR 正文/发布门不变；`docs/AUTO-FIX.md` 保留 001/002 历史事实并注明 003 起新报告改用 summary。
- [x] T028 [P] 更新 `docs/CONFIGURATION.md`：不新增/修改任何配置字段，保留 `autoFix.sddMode` 与字段计数 4/7/12 的现有说明；仅在自动修复说明区补一段非配置的「分析简述与卡牌展示」，说明 `brief.summary` 300 字限制、三块布局、旧记录兼容与 Spec 改动只读入口，并指向 `docs/AUTO-FIX.md`。
- [x] T029 [P] 更新 `docs/DEVELOPMENT.md`：按 T025 实跑结果更新四个离线测试脚本条数/总数（不写死 154），说明 `test/pipeline-view.mjs` 的 UI 源码契约（Node `readFileSync`，无 React 渲染依赖/jsdom/testing-library）、`pipelineView.ts` 纯函数覆盖边界、新增 `src/client/SpecChanges.tsx` 复用已打包的 antd `Drawer`（无新依赖）、新 v2/旧 v1 兼容 fixture 与 300/301/emoji 测试约定，并按 T026 实跑记录构建体积与 `dist/client.js` 必须由 `pnpm build` 重新生成的规则；保留 002 的 SDD fixture/假会话说明。
- [x] T030 [P] 更新 `docs/STATUS.md`：按 T025/T026 实际输出更新测试条数/总数、`pnpm test`/`pnpm typecheck`/`pnpm build` 结果与 `dist/client.js` 体积；新增 003 小节（实现/离线已验证范围、300/301/emoji 与旧 002 修复兼容、旧 001 展示、三块布局/Spec 改动只读 Drawer、无新依赖/配置/路由、PR 正文/发布门不变），保留 002 历史并标注「003 起新报告用 brief.summary，旧 analysis/direction 只读兼容」；真实 DSH 页面/点击/Esc/轮询/旧记录页面在未按 quickstart §3 执行并留证前必须列「未验证」与后续验证方法，不得虚报。
- [x] T031 最终差异审计（不提交，提交/PR 由 lead 决定）：确认改动仅限 `pipelineModel.js`、`index.js`、`src/client/{types,pipelineView,IssuePanel}.ts(x)`、新增 `src/client/SpecChanges.tsx`、`test/{pipeline-model,pipeline-view,smoke}.mjs`、`docs/{AUTO-FIX,CONFIGURATION,DEVELOPMENT,STATUS}.md`、`README.md`、由 `pnpm build` 生成的 `dist/client.js` 与本任务清单；确认未改 `spec.md`/`plan.md`/`research.md`/`data-model.md`/`contracts/`/`quickstart.md`/`checklists/`、002 历史产物、`package.json`/`pnpm-lock.yaml`/`build.mjs`/`vite.config.mjs`/`test/settings-model.mjs`、路由/状态机/配置/鉴权/PR 正文；无 `.env`/凭据/运行数据/临时 fixture；`git diff` 人工复核，测试条数、文档数字、构建产物与源码一致；未实际执行的人工任务保持 `[ ]`。

### Manual / Real Environment Validation (not in `pnpm test`)

> 以下任务只能由真人在真实 DSH + 问题面板环境按 [quickstart.md](./quickstart.md) §2–§3 执行；执行前一律视为「未验证」。不得用离线假会话、源码契约或纯函数结果替代页面证据。把每条的实际结果/日期/环境/issue 记录到 `docs/STATUS.md`；未执行或无证据的项继续写「未验证」。

- [ ] T032 真实页面验证 A（简述/详情/可访问状态，按 `specs/003-card-analysis-layout/quickstart.md` §3.A）：用隔离的问题库副本准备新 v2 卡，确认首次只显示「简述：…」（≤300 code point、内部换行 pre-wrap）与操作按钮，不显示 featurePaths/candidates/长摘要/spec/plan；分析详情默认不显示，按钮初始 `aria-expanded="false"`，点击后为 `true` 并变「收起分析详情」，依次显示长分析、相关文件、步骤、规格、计划，末尾在 US3 完成后显示「Spec 文档改动」且无空字段标题；再次点击收起为 `false`、内容消失；`fixSummary`/修复实现说明/验证结果位于独立且默认折叠的「修复与验证详情」区（`aria-expanded`/`aria-controls`），`sddViolations` 红色告警与 `pipeline.error` 在收起时仍可见，分支/提交/PR 元数据默认可见；同时验证无 `brief` 的旧 001 卡也显示兼容简述与分析详情折叠（无 summary 时不伪造简述），修复/验证内容也默认折叠；展开/收起不产生网络请求、不改变 `issues.json`/流水线状态；记录证据。
- [ ] T033 真实页面验证 B（Spec 改动按钮/Drawer，按 `specs/003-card-analysis-layout/quickstart.md` §3.B）：逐一验证仅 planned、仅 actual、planned+actual（同 path 不合并、数量去重）、candidates 非空、只有 candidates、无数据、SDD 关闭等 fixture（用隔离问题库副本）；无相关数据/仅 candidates/SDD 关闭时无按钮且详情无空区块；仅 planned 显示路径/动作与「计划改动，点击修复后才会写入」；actual 显示 Tag + path + 文档文件（spec/plan/tasks 等）；candidates 显示「候选（未确定，非授权目标）」且不混入 planned/actual、不计 count；Drawer 从右侧打开、宽度同 SettingsDrawer 风格、有顶部自绘关闭与底部「关闭」、Esc/遮罩可关闭、无保存/提交/修复按钮、打开/关闭无 POST/无状态变化且不改变详情展开状态；详情末尾区块与 Drawer 内容同源一致；15 秒轮询后状态保持（筛选卸载后可回默认）；记录证据。
- [ ] T034 真实页面验证 C（旧记录与报告契约，按 `specs/003-card-analysis-layout/quickstart.md` §3.C）：旧 002 v1 卡显示 `analysis`/`direction` 拼接的兼容简述（超过 300 code point 时显示 299+`…`，总长 ≤300、`legacy`），记录字段不被改写，修复按钮仍出现且点击能进入修复会话；旧 001 无 brief 卡统一使用紧凑布局：显示旧 `pipeline.summary` 派生的兼容简述（≤300，超长 299+`…`，`legacy`；无 summary 不显示简述），旧长摘要/规格/计划默认折叠在分析详情，`fixSummary`/`fixReport`/`verification` 在独立默认折叠的「修复与验证详情」，旧存储不改写、不伪造简述，修复入口不可用；用旧 `{analysis,direction}` 形状调用新 report 得到可读拒绝（旧格式不再接受），问题仍 `analyzing` 无 brief 半成品，再用 300 字合法 summary 重报成功且落库 `schemaVersion:2`/`summary`、无旧字段、顶层 `summary` 仍为长分析；PR（api 模式）正文与发布门预期不变（无新增简述小节）；记录证据。
- [ ] T035 真实页面验证 D（构建/文档/收尾，按 `specs/003-card-analysis-layout/quickstart.md` §3.D–§4）：刷新 DSH 页面确认加载的是 `pnpm build` 重新生成的 `dist/client.js`，页面无控制台错误（Drawer/useId/aria 等）；核对 `README.md`/`docs/AUTO-FIX.md`/`docs/CONFIGURATION.md`/`docs/DEVELOPMENT.md`/`docs/STATUS.md` 与实际行为、T025 实测测试条数、T026 实测体积一致；只把真实执行且有证据的项目写入 `docs/STATUS.md`，未执行项保留「未验证」与原因；确认 `.env`/凭据/运行数据未进入仓库，手工验证只使用问题库副本并已恢复配置；把结果与证据汇总给 lead（不替未执行项打勾）。

---

## Follow-up: 旧 001 记录统一紧凑布局（2026-12-25 用户反馈 #7）

> 用户刷新后反馈 issue #7（旧 001：无 `brief`/无 `sdd`，有 253 字旧 `summary`、808 字 `fixSummary`、spec/plan/fixReport/verification）卡片仍很长。`spec.md` 已修订 FR-004/005/006/010、SC-002/004 与假设；原「旧 001 保持旧布局」「修复/验证结果在折叠外」的已完成任务描述被本节取代。T032–T035 仍为人工任务，保持未勾选。

- [x] T036 在 `src/client/pipelineView.ts` 的 `briefSummary` 中增加旧 001 回退：没有 `pipeline.brief` 对象时取旧 `pipeline.summary` trim，按 Unicode code point 截到 ≤300（超长 299 + `…`），`legacy:true`；无 summary 返回空、不伪造；有 `brief` 对象（含空文字或 stale `analysisId`）时保持既有行为且不回退旧 summary；不修改入参/存储，不读 featurePaths/candidates。
- [x] T037 在 `src/client/IssuePanel.tsx` 中统一紧凑布局：移除旧 `!hasBrief` 分支、`open` 状态与 140 字「展开分析」摘要折叠；所有记录统一渲染 `BriefBlock`，用 `hasAnalysisDetails`（brief、旧 summary、files、steps、spec、plan 或 Spec 改动）门控默认折叠的分析详情入口（持久 hidden wrapper + `aria-expanded`/`aria-controls`）；旧 001 的 summary/spec/plan/files/steps 进入分析详情，无旧 summary 不显示简述；`sddViolations` 与 `pipeline.error` 始终可见，分支/提交/PR 短元数据保持可见。
- [x] T038 在 `src/client/IssuePanel.tsx` 中把 `fixSummary`、`FixReportBlock`、`VerificationBlock` 移入独立且默认折叠的「修复与验证详情」区域：`fixOpen`、`useId` 生成的 `fixRegionId`、`aria-expanded`/`aria-controls`、持久 hidden wrapper；仅 `hasFixDetails`（fixSummary/fixReport/verification）时显示入口；`hasFixDetails` 变 false 时通过 effect 复位 `fixOpen`；不重置 `detailsOpen`，不改变任何动作。
- [x] T039 更新 `test/pipeline-view.mjs`：新增旧 001 无 brief 回退旧 summary 的纯函数用例（含 253 字 #7 形状、trim、300/301、emoji、无 summary 不伪造、stale/brief 对象存在时不回退）与 UI 源码契约（旧 `!hasBrief`/140 字分支移除、统一折叠、`hasAnalysisDetails`/`hasFixDetails` 门控、修复/验证独立折叠与持久 aria 区域、`fixOpen` 复位、`sddViolations`/error 在全部折叠外、`package.json` 无新渲染器依赖）。
- [x] T040 更新 `README.md`、`docs/AUTO-FIX.md`、`docs/CONFIGURATION.md`、`docs/DEVELOPMENT.md`、`docs/STATUS.md` 的旧 001 布局/修复验证折叠描述与实测数字；由 `pnpm build` 重建 `dist/client.js`，运行 `pnpm test`、`pnpm typecheck`、`pnpm build`、`git diff --check` 并记录真实结果/体积。
- [ ] T041 真实页面验证 E（#7 旧 001 卡，配合 003 quickstart §3.A/C）：在真实 DSH 页面确认 #7 默认只显示状态/摘要元数据、253 字兼容简述、分析详情入口、PR 行、修复与验证详情入口；展开两个详情分别只显示对应内容；无 summary 的旧 001 不显示简述但可展开旧 spec/plan；无修复/验证内容时不显示该入口；刷新/15 秒轮询状态保持，折叠外 `sddViolations`/`pipeline.error` 仍可见；记录证据。未执行前保持未勾选。

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: 无依赖，可立即开始；T001/T002 均只读核对。
- **Foundational (Phase 2)**: 依赖 Setup；**阻塞所有用户故事**。T003/T004 可并行，T005 依赖 T003（同文件顺序执行）。
- **User Story 1 (Phase 3)**: 依赖 Foundational；不依赖 US2/US3，是 MVP。
- **User Story 2 (Phase 4)**: 依赖 US1 的 `BriefBlock`/`PipelineBlock` 结构（T015/T016）；只增强详情区域与折叠外边界，US2 完成时暂保留旧外层 SDD 变更块，不破坏旧 001。
- **User Story 3 (Phase 5)**: 依赖 US1 的 `briefFeatures`/`briefIsCurrent`/`sddChangesForDisplay` 与 US2 的详情区域/按钮行（T018/T019）；在详情区域末尾补 Spec 区块、加按钮/Drawer 并移除旧外层 SDD 块。纯函数 `specChangesForDisplay` 只依赖 Foundational/现有纯 helper，可先于 UI 完成。
- **Polish (Phase 6)**: 依赖 US1+US2+US3 完成；T025 先于 T026，T027–T030 需在 T025/T026 取得实测值之后，T031 最后；T032–T035 是真实环境人工任务，不属于 `pnpm test`，按 §3 顺序留证，未执行不得勾选。

### Task-Level Critical Dependencies

- **Foundational**: T003 的严格 `validateBrief` 供 T006/T013/T010 使用，T005 的 `validateStoredBrief` 供 T014/T010 使用；T004 的 `AnalysisBrief` 类型供 T015/T016/T021/T022/T023 使用。
- **US1 tests → implementation**: T006 验证 T003/T005；T007/T008 验证 T015/T016；T009 是所有 smoke 新场景的 fixture 前置，T010 依赖 T009 并验证 T011–T014/T016；T011→T012→T013→T014 都在 `index.js`，必须顺序执行；T015（`pipelineView.ts`）可与 T011–T014 并行，T016 依赖 T015。
- **US2**: T017 验证 T018/T019；T018→T019 同文件顺序；T019 依赖 T016 的 `BriefBlock` 分支与既有 `hasBrief` 结构。
- **US3**: T020 验证 T021/T022/T023/T024；T021 可先于/并行于 T022 的纯函数实现，T022 依赖 T021 导出的 `SpecChangesDisplay` 类型；T023 依赖 T018/T019 的按钮行与 T022 的组件；T024 依赖 T023 的 `specChanges`/`specOpen`，且 T023→T024 同文件顺序。
- **Polish**: T025→T026→T027–T030→T031；T027–T030 各自改不同文档可并行；T031 需等待全部源码、测试、构建与文档完成。T032–T035 依赖 T026 构建产物与 T031 审计后的工作树，按 quickstart §3.A→B→C→D 顺序执行；其中 T033 要求 US3 已完成，T034 要求旧 v1 兼容 fixture/T010 已实现。

### Parallel Opportunities

- Setup：T002 可与 T001 的基线检查并行（均只读、不改源码）。
- Foundational：T003（`pipelineModel.js` 严格校验）与 T004（`src/client/types.ts`）互不冲突，可并行；T005 必须在 T003 之后（同文件）。
- US1：T006（`test/pipeline-model.mjs`）与 T007（`test/pipeline-view.mjs`）可并行编写；T008 与 T007 同文件需顺序；T009/T010 同文件需顺序；T015（`src/client/pipelineView.ts`）可与 T011–T014（`index.js`）并行实现，T016 依赖 T015。
- US3：T020（`test/pipeline-view.mjs` 测试）与 T021（`src/client/pipelineView.ts` 纯实现）可在不同文件并行；T022 依赖 T021，之后 T023/T024 依次完成 `IssuePanel.tsx`。
- Polish：T027（`README.md`/`docs/AUTO-FIX.md`）、T028（`docs/CONFIGURATION.md`）、T029（`docs/DEVELOPMENT.md`）、T030（`docs/STATUS.md`）各自改不同文档，可在 T025/T026 实测后并行。

---

## Parallel Example

```text
# Foundational（两个文件互不依赖）
T003 [P] strict validateBrief + shared feature helper in pipelineModel.js
T004 [P] AnalysisBrief v1/v2 types in src/client/types.ts

# US1 测试准备（不同文件；同文件任务顺序执行）
T006 [P] [US1] validateBrief/validateStoredBrief boundary tests in test/pipeline-model.mjs
T007 [P] [US1] briefSummary/briefIsCurrent/panelActions tests in test/pipeline-view.mjs

# US1 实现（index.js 与客户端纯函数分属不同文件）
T011–T014 [US1] prompt/schema/report/startFix in index.js
T015 [P] [US1] briefSummary/briefFeatures/briefIsCurrent in src/client/pipelineView.ts

# US3 测试与纯函数可并行
T020 [P] [US3] specChanges matrix + UI source contracts in test/pipeline-view.mjs
T021 [P] [US3] specChangesForDisplay in src/client/pipelineView.ts
```

---

## Implementation Strategy

### MVP First (US1 Only)

1. 完成 Setup 与 Foundational（基线、`validateBrief`/`validateStoredBrief`、客户端类型）。
2. 完成 US1：测试先行覆盖 300/301/emoji/空/仅空白/legacy，再改 prompt、schema、report v2 写入、`startFix` 读取兼容、`briefSummary`/`briefFeatures`/`briefIsCurrent` 与 `BriefBlock`。
3. 独立运行 `node test/pipeline-model.mjs`、`node test/pipeline-view.mjs`、`node test/smoke.mjs` 与 `pnpm typecheck`，确认新报告只收 summary、旧 002 修复仍可用、旧 001 展示不变。
4. 这是最小可交付：用户看到的简述已是 300 字内单一结论；详情可访问性与 Spec 文档改动视图由后续故事增量补齐，US1 完成时**不要**把尚未实现的详情/Spec 按钮假装完成。

### Incremental Delivery

1. US1 通过后，再做 US2 的详情可访问性/空数据保护/折叠外区块，先跑源码契约与 typecheck；此时 US1 卡牌仍保留既有外层 SDD 展示，避免临时丢失信息。
2. 再做 US3：`specChangesForDisplay` 纯函数 → `SpecChanges.tsx` → `IssuePanel` 按钮/Drawer → 详情末尾区块并移除旧外层 SDD 块；跑 `pipeline-view` 源码契约与 typecheck。
3. 最后 Polish：完整 `pnpm test`/`pnpm typecheck`、`pnpm build` 重建 `dist/client.js`、按实测同步文档、差异审计。
4. 在真实 DSH 页面按 T032–T035 人工验证；未实际执行的项继续标「未验证」，不得为完成清单而勾选。

### Delivery Rules

- 不新增运行时/测试依赖，不改 `package.json`/`pnpm-lock.yaml`；不新增或修改 HTTP 路由、鉴权、`Config.autoFix`/设置字段、pipeline 状态、SDD 路径授权/文件保护/发布门、`buildPullRequestBody`/`verificationBrief`/`classifySddChangeSet`/`missingRequiredSddDocs`/`sddHistoryViolations`。
- 只读展示：`briefSummary`/`specChangesForDisplay`/Drawer 不 fetch/XHR、不写存储、不改变 issue/pipeline、不把候选变为授权目标；`sddViolations`、修复/验证结果保持在详情外。
- 测试必须离线可重复；源码契约断言不等于真实 React 渲染，真实视觉/点击/键盘/轮询另按 quickstart §3 人工验证并留证。
- 改了 `src/` 必须运行 `pnpm build` 由构建重新生成并纳入实现交付 `dist/client.js`；不得手改 `dist/`、不得保留中间产物、不得绕过构建守卫。
- 只有实际通过并留下证据的任务才能勾选；本章任务在实现前保持 `[ ]`，人工任务未执行前保持 `[ ]`。
