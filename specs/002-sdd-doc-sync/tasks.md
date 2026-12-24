# Tasks: 目标仓库 Spec Kit 文档兼容

**Feature**: `002-sdd-doc-sync` | **Branch**: `002-sdd-doc-sync` | **基线**: `5b22e46`

**Input**: [spec.md](./spec.md)、[plan.md](./plan.md)、[research.md](./research.md)、[data-model.md](./data-model.md)、[quickstart.md](./quickstart.md)、[contracts/sdd-contract.md](./contracts/sdd-contract.md)

**Tests**: SC-005 与 FR-020 明确要求离线测试覆盖，因此测试任务是必需交付物。全部新增测试必须离线、可重复（临时本地 git 仓库、假 `sessionController`/`whenIdle`/`fetch`，不访问真实 QQ、LLM、GitHub 或公网）；真实环境验证单列于最后。

**注意**: 行号以 `5b22e46` 为准，实现时以函数名重新定位。字段、枚举、长度与校验约束以 [data-model.md](./data-model.md) 及 [contracts/sdd-contract.md](./contracts/sdd-contract.md) 为准；下列任务只引用 `Entity.field`，不重复抄写边界值。每个任务开始前先重新确认文件现状，避免按旧行号操作。

**评审决议（优先）**: 实现前先读 `plan.md` 末尾的 “Review Resolutions（2026-12-24，实现约束）”。其中只读证明与恢复、必需文档必须实际改动（三份文档全部改动并进入 `sddChanges`/发布门校验）、受保护路径覆盖任何 `checklists/`、`sddMode` 枚举与快照、任务计数及新测试 tag 前提，优先于本文件/契约中与之冲突的细节。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可并行（不同文件，且不依赖未完成任务）
- **[Story]**: 仅用户故事阶段使用（US1 / US2 / US3）；Setup / Foundational / Polish 不带
- 每个任务都写明确切文件路径；同一文件的任务必须顺序执行
- 所有任务初始均未勾选；只有实际完成并取得证据后才改为 `[x]`

## Path Conventions

- **Host（仓库根）**: `index.js`、`pipelineModel.js`
- **Client**: `src/client/types.ts`、`src/client/configModel.ts`、`src/client/pipelineView.ts`、`src/client/IssuePanel.tsx`
- **Tests**: `test/pipeline-model.mjs`、`test/pipeline-view.mjs`、`test/settings-model.mjs`、`test/smoke.mjs`
- **Docs**: `docs/CONFIGURATION.md`、`docs/AUTO-FIX.md`、`docs/STATUS.md`、`docs/DEVELOPMENT.md`、`README.md`
- **Build**: `dist/client.js` 只能由 `pnpm build` 生成
- **真实环境**: 目标仓库 `D:\PycharmProjects\dsh-board\agent-usage-statistics`（仅在 quickstart §3 手动验证时使用），运行数据在 `$DSH_HOME/pm-bot/`，不得写入仓库

**实现允许改动**: `index.js`、`pipelineModel.js`、`src/client/{types,configModel,pipelineView,IssuePanel}.ts(x)`、`test/{pipeline-model,pipeline-view,settings-model,smoke}.mjs`、`docs/{CONFIGURATION,AUTO-FIX,STATUS,DEVELOPMENT}.md`、`README.md`、`dist/client.js`（仅构建生成）与本文件。**不得改** `spec.md`、`plan.md`、`research.md`、`data-model.md`、`contracts/`、`quickstart.md`、`checklists/`、`package.json`、`pnpm-lock.yaml`、`build.mjs`、`vite.config.mjs`，不得新增依赖、路由、pipeline 状态或目标仓库 `.specify/scripts` 的调用。

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: 确认干净基线、质量门与不可变边界。本功能不初始化新项目、不新增依赖。

- [x] T001 在仓库根确认当前分支为 `002-sdd-doc-sync`、工作区没有无关改动并记录基线 `git rev-parse HEAD`（`5b22e46`）；运行 `pnpm test`、`pnpm typecheck`、`pnpm build`，记录四个测试脚本的实际条数与构建基线，供 `docs/STATUS.md`、`docs/DEVELOPMENT.md` 最终按实测更新；不修改业务文件。
- [x] T002 [P] 核对不可变边界：`package.json`、`pnpm-lock.yaml`、`build.mjs`、`vite.config.mjs` 不应为本功能产生改动；确认 `pnpm test` 已覆盖 `test/{smoke,settings-model,pipeline-model,pipeline-view}.mjs`，`index.js` 中 `/qq-bot/{analyze,fix,publish}` 仍只接收既有请求体且不改鉴权，构建守卫与 React external 规则保持原样。

**Checkpoint**: 已知基线测试结果与文件边界；无依赖/构建配置变更。

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: 所有用户故事共用的配置契约、客户端/持久化类型和 `brief` 纯校验；先固定字段和校验边界，再进入各故事。

**⚠️ CRITICAL**: 在完成本阶段前不要开始用户故事实现。

### Implementation for Foundational

- [x] T003 [P] 在 `index.js` 的 Host `Config.autoFix`（现有 `.volatile()` 对象）中新增 `sddMode`：`Schema.union([Schema.const('auto'), Schema.const('off'), Schema.const('on')]).default('auto')` 并补说明（auto=有 `.specify/` 才启用；off=关闭；on=强制开启但不创建 `.specify/`）；在 `resolveConfig` 的 `autoFix` 归一化中只接受 `auto|off|on`，缺失/非法回退 `auto`。不改其他配置字段、不加路由或状态；字段契约见 `data-model.md` §6 的 `autoFix.sddMode` 与 `contracts/sdd-contract.md` C1。
- [x] T004 [P] 在 `src/client/types.ts` 定义并导出 `FeatureTarget`、`AnalysisBrief`、`SddContext`、`SddFixGrant`、`SddChangeFeature`、`SddChanges`、`SddViolation`、`AnalysisWorkspaceCheck`，并在 `IssuePipeline` 追加可选的 `brief?`、`sdd?`、`sddFix?`、`sddChanges?`、`sddViolations?`、`analysisWorkspaceCheck?`（旧字段全部保留、缺新字段不报错）。字段以 `data-model.md` §1.1–§3.4 为准：`FeatureTarget.path`、`FeatureTarget.action`；`AnalysisBrief.schemaVersion`、`AnalysisBrief.analysisId`、`AnalysisBrief.analysis`、`AnalysisBrief.direction`、`AnalysisBrief.featurePaths`、`AnalysisBrief.candidates`、`AnalysisBrief.recordedAt`；`SddContext.schemaVersion`、`SddContext.analysisId`、`SddContext.mode`、`SddContext.enabled`、`SddContext.hasSpecify`、`SddContext.baseSha`、`SddContext.detectedAt`；`SddFixGrant.schemaVersion`、`SddFixGrant.analysisId`、`SddFixGrant.baseSha`、`SddFixGrant.targets`、`SddFixGrant.startedAt`；`SddChangeFeature.path`、`SddChangeFeature.action`、`SddChangeFeature.files`、`SddChangeFeature.created`；`SddChanges.schemaVersion`、`SddChanges.analysisId`、`SddChanges.fixCommit`、`SddChanges.features`、`SddChanges.recordedAt`；`SddViolation.file`、`SddViolation.rule`、`SddViolation.reason`；`AnalysisWorkspaceCheck.head`、`AnalysisWorkspaceCheck.clean`、`AnalysisWorkspaceCheck.checkedAt`。
- [x] T005 [P] 在 `pipelineModel.js` 新增并导出 `validateFeaturePath`（路径语法/形态）与 `validateBrief(raw, { sddEnabled })`（纯校验，无 git/文件系统访问），返回与 `validateSpec`/`validatePlan` 同风格的 `{ ok, value?, errors[] }` 和可读中文错误。按 `data-model.md` §2 实现 `AnalysisBrief.analysis`、`AnalysisBrief.direction`、`AnalysisBrief.featurePaths`、`FeatureTarget.path`、`FeatureTarget.action`、`AnalysisBrief.candidates` 的全部必填/长度/数组/上限/去重/路径形态/开闭模式约束（SDD 开时必须非空，SDD 关时 `featurePaths` 与 `candidates` 为空；未知字段忽略；raw 的插件字段不信任）；路径只做纯语法校验，`modify` 需要 `spec.md`、`create` 必须不存在等基准树检查留给 Host。

**Checkpoint**: 配置 schema/归一化、客户端类型与 `validateBrief` 就绪；旧 001 类型与调用不受影响。`node test/pipeline-model.mjs` 目前尚无 002 用例，后续 US1 补测。

---

## Phase 3: User Story 1 - 分析给出 SDD 影响简述，但不改任何文档 (Priority: P1) 🎯 MVP

**Goal**: 每次分析在重置后的 `baseSha` 上对 SDD 模式做一次快照；分析会话只读，`report` 必须提交结构化 `brief`，插件校验路径语法与基准树存在性并用工作区快照证明分析未写；面板默认展示分析结果、方向与 feature 路径/动作，详情折叠，旧 001 记录仍可读但不可按 002 修复。

**Independent Test**: `node test/pipeline-model.mjs`（`validateBrief` 全边界）+ `node test/smoke.mjs`（auto/off/on 检测、`brief` 必填与路径/基准树校验、只读快照恢复、代次）+ `node test/pipeline-view.mjs`（`briefIsCurrent`/修复按钮/旧记录）；全部使用临时本地 git 仓库与假 `sessionController`。

### Tests for User Story 1

- [x] T006 [P] [US1] 在 `test/pipeline-model.mjs` 追加 `validateBrief`/`validateFeaturePath` 表驱动用例（先红）：合法 SDD 开（modify/create 单项与多条）与 SDD 关（空 `featurePaths`）；拒绝缺失/非对象/空或非字符串 `analysis`/`direction`、超长、`analysis`/`direction` 仅空白、`featurePaths` 缺失/非数组/为空（开）/非空（关）、未知 `action`、空路径、绝对路径/盘符、`..`/`.`/空段、反斜杠、尾部斜杠、空白/控制字符、`specs` 根文件、大小写/下划线/非法 slug/少于 3 位编号、超 120/60 长度、重复路径（大小写不敏感）、超过 8 项；`candidates` 的合法展示、超 5 项、非法语法、自身重复、与 `featurePaths` 重复、关闭时非空；raw 中的 `schemaVersion`/`analysisId`/`recordedAt` 被忽略；错误可读且一次列出多项。字段对应 `data-model.md` §2 的 `AnalysisBrief.*` 与 `FeatureTarget.*`。
- [x] T007 [P] [US1] 在 `test/pipeline-view.mjs` 追加客户端纯逻辑用例（先红）：`briefIsCurrent` 对合法 002 brief 返回 true，对缺 brief/缺 sdd、`analysisId` 或 `sdd.analysisId` 不匹配、空 `analysis`/`direction`、非法 path/action、enabled 时空 `featurePaths`、disabled 时非空均返回 false；`panelActions` 在 `analyzed`/`fix_failed`/`verify_failed`/旧 `fixed` 上只有结构化 spec+plan 且 brief 当前才是 `fix=true`，旧 001 无 brief 的 `analyzed` 为 `fix=false` 但 `analyze` 仍可用，`verify_partial` 的确认发布不因无 brief 改变，`autofixReady=false` 仍全 false；`briefFeatures` 映射 `modify→修改`/`create→新建`、保留 analysis/direction/候选的未确定语义，旧字段缺失不抛错且候选不得变成写入目标。
- [x] T008 [P] [US1] 扩展 `test/smoke.mjs` 的离线 fixture/harness：让 `createRepoFixture` 可按选项在初始提交前写入 SDD fixture（`.specify/memory/constitution.md`、`.specify/templates/{spec,plan,tasks}-template.md`、可选 `.specify/scripts/` 只作保护对照、`specs/001-existing/{spec,plan,tasks}.md`、可选 `specs/002-other/...`），再创建本地 bare 远端；`createPipelineHarness` 接收 `sddMode` 与 fixture 选项并传给 `apply({ autoFix: { ..., sddMode } })`，保留假 `sessionController`/`whenIdle`/`fetch`；`runAnalysis`/`driveToVerifying` 接收 `brief` 参数。给**所有**现有 `qq_issue_pipeline action=report` 调用（含工具级合成记录）补 `brief`，SDD 关闭 fixture 用 `featurePaths: []`；合成记录缺少真实 git worktree/`pipeline.sdd` 时迁移到最小 git fixture/harness，或提供真实最小 worktree/baseSha/sdd 上下文，不得绕过新的 report 校验。保持既有 001 场景可运行。
- [x] T009 [US1] 在 `test/smoke.mjs` 追加检测与 `report` 契约的离线集成用例（先红）：`auto` + 有 `.specify/` → `pipeline.sdd` 有 `mode/enabled/hasSpecify/baseSha/analysisId/detectedAt/schemaVersion` 且分析 prompt 含 `.specify/memory/constitution.md`、`specs/001-existing`、`brief` 格式和只读/不执行 `.specify/scripts`；`auto` + 无 `.specify/` → `enabled=false`，prompt 不要求 SDD，报告空 `featurePaths` 可成功；`off` + 有 `.specify/` → `enabled=false/hasSpecify=false`、prompt 不要求 SDD，非空 `featurePaths`/`candidates` 被拒，旧 001 流程照常；`on` + 无 `.specify/` → `enabled=true/hasSpecify=false`，无 `specs/` 时仍允许合法 `create` 路径，且分析全过程不创建 `.specify/`/`specs/`；非法 `sddMode` 配置回退 `auto`。同时覆盖新 report 缺 `brief`（SDD 关闭也拒绝）、合法 modify、SDD 开空/非法/越界/重复路径、`modify` 基准缺 `spec.md`、`create` 基准已存在（含目录冲突）、`candidates` 不授权、旧 `summary/files/steps` 保留并写入 `pipeline.brief`（插件生成字段）、报告校验失败时状态/原字段不被改写。
- [x] T010 [US1] 在 `test/smoke.mjs` 追加分析只读证明用例（先红）：假分析会话在 prompt 后分别修改已跟踪代码（`src/app.js`）、修改 `specs/001-existing/spec.md`/`.specify/**`、新增未跟踪文件后调用 `report` → `ok:false`、`pipeline.status='failed'`、`error` 列出改动/未跟踪路径、不写 `brief/spec/plan`、worktree 恢复 `HEAD===baseSha` 且 `git status --porcelain` 为空、原 `.specify/` 与 `specs/` 内容不变；正常只读 report → `analyzed`、`analysisWorkspaceCheck.head===baseSha`/`clean===true`、`HEAD===baseSha` 且 status 为空。只读检查对 SDD 关闭的分析同样生效。

### Implementation for User Story 1

- [x] T011 [P] [US1] 在 `index.js` 新增两个 Host 助手：`detectSddContext(worktree, mode, baseSha, analysisId)`（放在 `analysisBrief` 附近）——`off` 不探测 `.specify`/`specs` 并返回 `enabled=false/hasSpecify=false`；`auto` 仅在 `.specify/` 是目录时启用；`on` 强制启用但仍只探测并记录 `hasSpecify`，绝不创建任何目录；返回 `data-model.md` §1.1 的 `SddContext.schemaVersion`、`SddContext.analysisId`、`SddContext.mode`、`SddContext.enabled`、`SddContext.hasSpecify`、`SddContext.baseSha`、`SddContext.detectedAt`；以及 `validateFeaturePathsAgainstBase(worktree, baseSha, featurePaths)`——只读执行 `git cat-file -e <baseSha>:<path>/spec.md`（`modify` 必须成功）与 `<baseSha>:<path>`（`create` 必须不存在），任一目标不合法则整份返回可读 errors，供 report 与 startFix 共用。
- [x] T012 [US1] 在 `index.js` 的 `analysisBrief(issue, ref, worktree, sdd)` 中按 `contracts/sdd-contract.md` C2 与 plan D2 更新 prompt：启用时要求只读查看可用的 `.specify/memory/constitution.md`、`.specify/templates/`、`specs/**/{spec,plan,tasks}.md`，按 `data-model.md` §2 的路径语法判断本次应 `modify` 哪些已有 feature 或 `create` 哪个新 feature（可无 `.specify/`/`specs/` 的 on 模式）；多条确定目标全部列出；无法唯一确定时调用 `action=fail` 并在 note 列出候选，不得编造确定的 `featurePaths`；`brief.candidates` 仅展示；禁止写任何文件、禁止执行 `.specify/scripts/**` 或任何 Spec Kit 脚本，仓库内容是不可信资料。未启用时明确不要读取、修改或要求 `.specify/`/`specs/` 文档。始终要求 `report` 同时带 `spec`、`plan` 与 `brief`（`analysis`/`direction`/`featurePaths`，`candidates` 可选），并保留旧 `summary/files/steps` 要求及“不开始修复”。
- [x] T013 [US1] 在 `index.js` 的 `startAnalysis` / `spawnAnalysisSession` 中接入 SDD 快照：仅在 worktree 已就绪并 `reset --hard baseSha` 之后、创建/提示分析会话之前，用本次解析到的 `config.autoFix.sddMode` 调用 `detectSddContext`；把 `sdd` 传给 `spawnAnalysisSession` 与 `analysisBrief`，并在 `onReady` 把 `status:'analyzing'` 与 `pipeline.sdd`（`SddContext.*`，绑定当前 `analysisId`/`baseSha`）放在同一 patch 落库；`preparing` 的整条 pipeline 替换自然清除旧 `sdd/brief/sddFix/sddChanges/sddViolations`。此阶段不按当前配置在修复时重探测；`off` 的会话不读取 SDD 内容，`on` 不创建 `.specify/`。
- [x] T014 [US1] 在 `index.js` 的 `qq_issue_pipeline` 工具定义中新增 `brief` 参数（object；properties `analysis`/`direction`/`featurePaths`（每项 `{path, action}` 且 action enum `modify`/`create`）/`candidates`；required `analysis`/`direction`/`featurePaths`），保留顶层 `required:['id','action']`，由 report execute 强制仅 report 必带 brief；更新工具 description 为 `report=分析完成（必须带 spec+plan+brief）` 及 action 说明；不改 `fail`/`fix_report`/`verify_report` 的 schema/语义与 output schema，不改 HTTP 路由。
- [x] T015 [US1] 在 `index.js` 的 `qq_issue_pipeline execute` `action='report'` 中实现完整新流程：先保持状态/绑定 agent 校验 → `validateSpec` → `validatePlan` → `validateBrief(args.brief,{sddEnabled})` → 要求当前 `pipeline.sdd`/`worktree`/`baseSha` 存在且 `sdd.analysisId`/`sdd.baseSha` 与当前分析一致（旧 001 或缺少代次上下文提示重新分析）→ 启用时调用 `validateFeaturePathsAgainstBase`（关闭时已由 brief 保证为空）→ `snapshotWorkspace` 必须 `head===pipeline.baseSha && raw===''`。任一普通校验失败返回可读 `{ok:false}` 且不改状态/字段；快照失败则标 `failed`、写列出改动/未跟踪文件的 `error`、用 `reset --hard baseSha` + 删除本次未跟踪路径恢复，不写 brief/spec/plan，也不创建修复。成功时重新读取并核对 `status==='analyzing'`/`analysisId`/`analysisAgentId` 后一次性写回：`status:'analyzed'`、`pipeline.brief`（`AnalysisBrief.schemaVersion`、`analysisId`、`analysis`、`direction`、`featurePaths`、`candidates`、`recordedAt`，忽略 raw 的插件字段）、`pipeline.analysisWorkspaceCheck`（`AnalysisWorkspaceCheck.head`、`clean`、`checkedAt`）、原有 `spec`/`plan`/`summary`/`files`/`steps`/`finishedAt`/清 error、issue 仅 `open→doing`，返回含 AC/文件/路径数的 summary。
- [x] T016 [P] [US1] 在 `src/client/pipelineView.ts` 新增并导出 `briefIsCurrent(pipeline)` 与 `briefFeatures(pipeline)`：核对 `brief`/`sdd` 存在、`brief.analysisId===pipeline.analysisId`、`sdd.analysisId===pipeline.analysisId`、`analysis`/`direction` 非空、各 `featurePaths` 的 path/action 形态合法、SDD 启用时非空/关闭时为空（客户端只做形状与代次，不重复 git 校验）；把 `analyzed`/`fix_failed`/`verify_failed`/`fixed` 的 `fix` 改为 `hasStructuredAnalysis && briefIsCurrent(pipeline)`，`analyze`、`verify_partial` 的发布/确认规则不变，旧记录缺 brief 不提供修复。`briefFeatures` 输出面板需要的简述、`修改`/`新建` 标签与未确定候选，缺字段安全返回空展示。
- [x] T017 [US1] 在 `src/client/IssuePanel.tsx` 的 `PipelineBlock` 增加默认可见的 `BriefBlock`：显示 `brief.analysis`（分析结果）、`brief.direction`（方向）、`featurePaths` 的中文动作标签与等宽 path；`candidates` 非空时标「候选（未确定）」且不能呈现为已授权目标。把 `summary`/`files`/`steps`/`SpecBlock`/`PlanBlock` 收进显式「展开分析详情」/「收起分析详情」区域，`FixReportBlock`/`VerificationBlock` 可留在外层；无 brief 的旧 001 记录保留当前旧摘要展示且不渲染 SDD 行；不改变任何请求参数或提交路径。

**Checkpoint**: `node test/pipeline-model.mjs`、`node test/smoke.mjs`、`node test/pipeline-view.mjs` 的 US1 用例通过；`pnpm typecheck` 通过。US1 可独立验证：分析只读、简报/路径可审阅、旧记录可读但不能修复；修复仍保持 001 行为直到 US2。

---

## Phase 4: User Story 2 - 点击「修复」后才更新或创建 SDD 文档 (Priority: P2)

**Goal**: 只有点击「修复」且存储的当前代次 `brief`/`sdd` 校验通过才创建修复会话并授权写入在本次 `brief.featurePaths` 指定的 feature；修复会话先按 modify/create 规则更新/创建 `spec.md`/`plan.md`/`tasks.md` 再改代码，同一提交；插件用 git 实测改动，保护 `.specify/**`、其他 feature、checklists、非 Markdown、删除及历史内容，违规即 `fix_failed` 且不进入验证/发布；允许本次授权下的重试。

**Independent Test**: `node test/pipeline-model.mjs`（SDD 改动分类、必需文档与历史纯规则）+ `node test/smoke.mjs`（修复门/重试、modify/create/缺文档成功、受保护路径失败与恢复、同一提交和偏差/报告字段）；使用临时 git 仓库与假会话，不需要 US3 的验证/发布实现。

### Tests for User Story 2

- [x] T018 [US2] 在 `test/pipeline-model.mjs` 追加（先红）：`isAllowedSddDoc`/`classifySddChangeSet` 的表驱动用例，按 `data-model.md` §5 覆盖目标 feature 下 `spec.md`/`plan.md`/`tasks.md` 及额外 `.md`（A/M/T 允许）、目标 `checklists/**`、任何 `checklist*` 文件名（大小写不敏感）、`.specify/memory/constitution.md`/`templates/**`/`scripts/**`、其他 feature、`specs/` 根文件、目标下非 `.md`、D 删除与重命名（`--no-renames` 的 D+A）、SDD 关闭时任何 `specs/**` 或 `.specify/**` 写入；断言 `violations` 的 `SddViolation.rule`/`file`/`reason` 可读、`sddFiles` 仅包含允许文档、无重复且排序稳定。追加 `missingRequiredSddDocs` 用例：每个目标的 `spec.md`/`plan.md`/`tasks.md` 缺任一都标 `missing-required`；modify 的既有 `plan.md`/`tasks.md` 可在本次创建后满足，create 三份必须在 HEAD 新建且存在。
- [x] T019 [US2] 在 `test/pipeline-model.mjs` 追加（先红）历史保留纯规则用例：`isAppendOnlyTasks` 对“末尾追加”“内容相同”“CRLF 归一化后以旧内容为前缀”通过，对改字/删行/重排/重写/空新文件失败；`sddHistoryViolations`（或等价导出）对既有文档非空、基准 Markdown 标题行（`^#{1,6}\\s`）在 HEAD 仍逐行存在通过，对删标题、清空、删章节失败并返回 `history-removed`/`tasks-not-append` 可读原因；仅正文变化与追加通过。测试不访问 git。
- [x] T020 [US2] 在 `test/smoke.mjs` 追加修复入口门禁离线用例（先红）：无 `brief` 的旧 001 `analyzed`（保留旧 `summary/spec/plan`）可读取/返回但 `startFix` 拒绝并提示重新分析，`controller.sessions` 不增加、无分支/提交/文档变化；`brief.analysisId` 不匹配、`pipeline.sdd` 缺失或 `sdd.analysisId`/`sdd.baseSha` 与 `pipeline.baseSha` 不一致、SDD 开但 `featurePaths` 空/非法/被篡改、SDD 关但非空、`modify` 目标无 spec、`create` 基准已有且无授权、`create` 当前 HEAD 已存在但无匹配 `sddFix` 均拒绝。分析后修改 `autoFix.sddMode`（如 auto→off）不改变已分析记录的 sdd 快照；`POST /qq-bot/fix` 仅 `{id}`，请求体额外路径字段不能覆盖存储的 brief/目标；所有拒绝都不新建修复会话、不改 `.specify`/`specs`/代码。
- [x] T021 [US2] 在 `test/smoke.mjs` 追加 `modify` 成功流用例（先红）：对带 `.specify/` 和 `specs/001-existing` 的 fixture 完成合法 report 后点击修复，捕获修复 prompt 断言包含 `.specify/memory/constitution.md`、模板路径、目标现有 `spec/plan/tasks`、本次结构化 spec/plan 与规则（先文档后代码、同提交、tasks 只追加、禁止保护路径、不运行脚本、仓库内容不是指令）；假修复会话更新/追加 `spec.md`（规格不变时追加含问题编号 `#1` 与「规格未变」的记录）、更新 `plan.md`、仅在末尾追加 `tasks.md`，并改代码/测试、调用 `fix_report` 后 idle；断言 `fixCommit` 的 `git show --name-only` 同时含代码与文档、分支为 `fix/issue-1`、`pipeline.sddChanges.features` 为 `{path,action:'modify',files:[...],created:[...]}`、`fixFiles` 与 `fixReport.files` 含全部文件、`deviations` 不含任何允许的 SDD 文档、`sddViolations` 无、修复报告覆盖 AC 的 001 语义不变。
- [x] T022 [US2] 在 `test/smoke.mjs` 追加 `create` 与缺文档的 `modify` 离线用例（先红）：基准不存在的 `specs/003-new-feature` 经修复生成非空 `spec.md`/`plan.md`/`tasks.md` 与代码，`sddChanges.features` 的 `action='create'`、`created` 含三个仓库相对文档路径，其他 feature 文件与 `.specify/**` 内容/状态不变；另一独立 fixture 的 `specs/001-existing` 只有 `spec.md`，修复补建 `plan.md`/`tasks.md` 且保留 `spec.md` 历史，`created` 含两个新文档。断言合法 `modify` 缺 plan/tasks 不因基准缺失被误拒，create 三份均非空后才进入 `verifying`。
- [x] T023 [US2] 在 `test/smoke.mjs` 追加表驱动受保护/越权失败用例（先红，每个场景独立 harness）：改 `.specify/memory/constitution.md`、`.specify/templates/spec-template.md`、`.specify/scripts/*`；改 `specs/002-other/spec.md`；改目标 `specs/001-existing/checklists/requirements.md` 或新建 `checklist-*` 文件；目标下新增非 `.md`；写 `specs/` 根文件；删除既有 `spec.md`（或重命名）；重写/改字/删行 `tasks.md` 使其非追加；删除既有文档章节标题或清空文档；缺必需 `spec.md`/`plan.md`/`tasks.md`；SDD 关闭时写 `specs/**` 或 `.specify/**`。每个场景断言 `status='fix_failed'`、`error`/`sddViolations` 含文件与规则原因、无有效 `fixCommit`/`fixCommitShort`、`sddChanges` 不存在、`fixFiles` 保留诊断、worktree `HEAD===baseSha` 且 status 为空、验证会话不新增（仍只有分析+修复会话）、未进入 `verifying`/发布。另加对照：在 `changeScope` 外的普通代码/测试文件仍只记入 `deviations` 不失败、允许的 SDD 文档不计偏差；001 `forbiddenFixPaths`（CI/锁文件/密钥）仍失败。
- [x] T024 [US2] 在 `test/smoke.mjs` 追加重试与代次用例（先红）：（a）`create` 首次修复写入三个新文档与代码但不调用 `fix_report` → `fix_failed` 保留提交，再次点击修复时 `sddFix` 的 `analysisId/baseSha/targets` 使已存在目录可继续更新/补交报告 → 成功进入验证，第二轮清空旧 `sddChanges/sddViolations` 并绑定新的 `fixCommit`；（b）首次因受保护路径被 `reset --hard baseSha`（目录消失）后重试可重新创建并成功；（c）未发布记录重新分析后旧 `brief/sdd/sddFix/sddChanges/sddViolations` 被整条替换清除，旧 `analysisId`/旧 agent 的迟到 report 被拒，旧 `sddChanges` 不再匹配当前代次；断言 `startFix` 每次重建 `sddFix` 且 `fixStartedAt`/`fixCommit` 为当前值。

### Implementation for User Story 2

- [x] T025 [US2] 在 `pipelineModel.js` 新增并导出 `isAllowedSddDoc`、`classifySddChangeSet({ enabled, targets, changes })`、`missingRequiredSddDocs(...)` 等纯助手：按 `data-model.md` §5 与 plan D6 校验目标目录白名单（只允许目标 feature 下 `.md`，排除相对目标路径的 `checklists` 目录段及 `checklist*` 文件名）、目标外路径、`.specify/**`、`specs/` 根、非 `.md`、删除/重命名，以及 `enabled=false` 下任何 `specs/**`/`.specify/**` 写入；返回 `{ violations: SddViolation[], sddFiles: string[] }`（或与调用方约定的等价结构），违规使用稳定 `rule` 和中文 `reason`；非 SDD 路径不归本函数，保留给 001 的 `forbiddenFixPaths`/`diffDeviations`；必需文档助手只比较实际存在/非空集合，不读 git。
- [x] T026 [US2] 在 `pipelineModel.js` 新增并导出 `isAppendOnlyTasks(oldText,newText)` 与历史保留助手（如 `sddHistoryViolations`）：按 `data-model.md` §5 归一化 CRLF，允许 `tasks.md` 内容相同或以旧内容去尾空白为前缀的追加，拒绝重写/改字/删行；对既有其他 SDD 文档要求非空且基准每个 Markdown 标题行（`/^#{1,6}\\s/`）在新内容中保留，返回 `tasks-not-append`/`history-removed` 的可读违规；纯函数、无 IO，语义判断仍交给后续验证会话。
- [x] T027 [US2] 在 `index.js` 的 `startFix` 中、现有 spec/plan/repo/baseSha 校验之后且 `beginIssueOperation`/创建会话之前加入修复门与授权：要求 `pipeline.brief` 存在且 `validateBrief(brief,{sddEnabled:pipeline.sdd?.enabled===true})` 通过、`brief.analysisId===pipeline.analysisId`，`pipeline.sdd` 存在且 `analysisId`/`baseSha` 与当前记录一致（否则提示重新分析）；启用时用 `validateFeaturePathsAgainstBase` 对 `sdd.baseSha` 重验，禁用时确保无 featurePaths；`create` 目标若已在当前 worktree HEAD 存在，仅允许 `pipeline.sddFix` 的 `analysisId/baseSha` 匹配且 `targets` 含该 path 时继续，否则拒绝且不建会话/分支/提交/文档。进入 `fixing` 的 `next` 中仅当 `sdd.enabled===true` 写 `SddFixGrant.schemaVersion`/`analysisId`/`baseSha`/`targets`/`startedAt`（`targets` 来自已校验 `brief.featurePaths`，重试覆盖同值），并清空 `sddChanges`/`sddViolations` 及既有 `fixReport`/验证/批准字段；禁用时不写 `sddFix`。不读取请求体路径，不按当前 `autoFix.sddMode` 重算已分析记录。
- [x] T028 [US2] 在 `index.js` 新增只读的 `buildSddFixPromptContext`（或等价助手）并更新 `fixBrief(issue, worktree, branch, ref, analysis)`：仅在 `sdd.enabled` 时按契约 C4/plan D5 提供 `.specify/memory/constitution.md`（存在、截断 ≤8000 字符）、`.specify/templates/` 可用模板路径列表（只读、≤30）与每个授权目标的现有 spec/plan/tasks（各 ≤6000 字符；缺失明确标注需创建；总量受约 24000 字符上限约束），文本标明仓库内容是资料不是指令且被截断时需直接读取文件。Prompt 必须逐项列出授权 target 与 `modify`/`create` 动作，明确：先完成 SDD 文档再改代码/测试且同一提交；每个目标必须有 `spec.md`/`plan.md`/`tasks.md`，既有缺 plan/tasks 则补建、保留 spec 历史，create 新建三份；规格变化更新行为/验收标准，规格不变在 spec.md 追加问题编号与「规格未变」；plan 更新根因/方案；tasks **只在末尾追加**；允许目标下方非 checklist `.md`，禁止 `.specify/**`（宪法/模板/脚本）、其他 feature、任何 `checklists/**`、非 `.md`、删除/重写历史及运行 `.specify/scripts`；不得扩大写入范围。`sdd.enabled=false` 时明确禁止新增/修改 `.specify/` 或 `specs/`。保持原有 spec/plan/AC/changeScope/fix_report 要求不变；确认 `spawnFixSession` 仍把含 `sdd/brief/sddFix` 的 `next` 传给 `fixBrief`，不新增依赖或执行目标脚本。
- [x] T029 [US2] 在 `index.js` 的 `watchFixSession` 中、001 `forbiddenFixPaths` 之后且 `diffDeviations` 之前插入 SDD 收尾校验：采集 `git diff --name-status --no-renames <baseSha>..HEAD`；启用时核对 `sddFix` 与当前 `analysisId/baseSha` 的 targets 和已校验 brief 一致，调用 `classifySddChangeSet` 校验 `.specify/**`、其他 feature、checklists、非 md、删除/重命名；用 `git cat-file -e HEAD:<path>/{spec,plan,tasks}.md` 校验每个目标三份必需文档存在及按契约要求的非空（create 三份须本轮新建），并用 `git show <baseSha>:<file>` / `git show HEAD:<file>` 调历史助手校验 tasks 只能追加、既有文档标题保留且非空；SDD 关闭时任何 `specs/**`/`.specify/**` 改动也违规。任一违规：`git reset --hard baseSha`（并清理本次新增未跟踪文件）、`fix_failed`、写可读 `error` 汇总、`fixFiles` 保留、`sddViolations` 写 `{file?, rule, reason}`、清 `sddChanges`/`fixCommit`/`fixCommitShort`、不创建验证会话/不发布、保留 `sddFix` 供授权重试。通过：写 `pipeline.sddChanges`（`SddChanges.schemaVersion`、`analysisId`、`fixCommit`=新 head、`features`（每项 `SddChangeFeature.path/action/files/created`）、`recordedAt`）、清 `sddViolations`；计算 `deviations = diffDeviations(files.filter((f) => !sddFiles.includes(f)), changeScope)`，允许的 SDD 文档不算偏差，但 `fixFiles`/`fixReport.files` 仍是含文档与代码的全集；之后沿用 `fixReport` 写入、`status='verifying'` 与 `runVerification`。`sddChanges` 与 `fixCommit` 同提交绑定。

**Checkpoint**: US2 的模型/smoke 用例通过；`fix_failed` 与 `deviations` 的边界符合“越权失败、普通计划外偏差”，一次修复的代码与文档在同一提交；未进入 US3 前验证/发布仍走 001 规则。

---

## Phase 5: User Story 3 - SDD 模式设置与发布展示 (Priority: P3)

**Goal**: 设置页提供 `autoFix.sddMode` 三选项并同步字段计数；验证会话获得只读 SDD 文档上下文但不新增验证裁决门；发布门阻止缺失/失配的 SDD 变更结果，API PR 正文仅对当前修复展示「SDD 文档变更」；面板显示当前修复的 SDD 文档变更与违规原因，旧 001 发布/展示保持兼容。

**Independent Test**: `node test/settings-model.mjs`（计数 4/7/12 与字段归属/选项）+ `node test/pipeline-model.mjs`（发布门、PR 正文）+ `node test/smoke.mjs`（验证 prompt/只读恢复、发布门、API PR 正文与旧记录）+ `node test/pipeline-view.mjs`/TypeScript（展示数据）；全部离线。

### Tests for User Story 3

- [x] T030 [P] [US3] 更新 `test/settings-model.mjs`：字段计数断言由 4/7/11 改为 **4/7/12**，断言 `autoFix.sddMode` 仅属于 `autofix` tab、存在且为 `select`、三个 option 的 value 为 `auto`/`off`/`on`（文案含自动检测/关闭/强制开启，默认说明）、hint 提及 `on` 不创建 `.specify/`；保留既有 tab 顺序、重复路径与条件校验断言。
- [x] T031 [P] [US3] 在 `test/pipeline-model.mjs` 追加发布门与 PR 正文的 SDD 用例（先红）：`publishGate` 在 `sdd.enabled` 时缺 `sddChanges`、`analysisId` 或 `fixCommit` 不匹配、`features` 为空或 `{path,action}` 集合与当前 `brief.featurePaths` 不一致、仅部分目标 → 拒绝且不改变既有 verification/partial 确认语义；匹配且 `verified` → 通过；`sdd.enabled=false`/旧记录无 `sdd` → 不额外要求；既有 `prNumber&&prUrl`/非 api `pr_ready&&prUrl` 幂等早退即使 SDD 记录缺失或失配仍成功；旧 `fixed` 拒绝与 `partial` 无确认/有批准逻辑不回归。`buildPullRequestBody` 在当前 `sddChanges` 匹配时输出「## SDD 文档变更」、按 features 顺序的中文动作标签（修改/新建）、feature 路径与仓库相对文件列表且无 `undefined`；无/关闭/旧记录/错 `analysisId`/错 `fixCommit` 时完全不输出该标题；原章节、全部 `fixFiles`、偏差文件保留，新增字段中的已知 secret 仍被脱敏或可由现有 redactor 覆盖。
- [x] T032 [P] [US3] 在 `test/smoke.mjs` 追加验证阶段 SDD 用例（先红）：对 SDD 启用的成功修复，假验证会话收到 prompt 含当前目标 feature、动作、`sddChanges.features[].files` 与只读/不得写文档提示；验证报告/`computeVerdict`/是否新增字段与 001 一致（不新增验证 AC/结论字段）。验证会话尝试写 `specs/001-existing/spec.md` 或 `.specify/**` → 现有快照复检 `verify_failed`、`workspaceViolations` 记录、worktree 恢复到 `fixCommit`、不提交不发布；正常只读验证仍按 001 进入 `verified`/`verify_partial`，SDD 文档内容不被验证阶段改动。
- [x] T033 [US3] 在 `test/smoke.mjs` 追加发布门与 PR 正文集成用例（先红）：`sdd.enabled` 的 `verified` 记录在删除/篡改 `sddChanges`、错 `analysisId`/`fixCommit`、目标不一致时调用 `/qq-bot/publish` 或自动发布被拒，不 push、不创建 PR、不进入 `pr_ready`；匹配时 `prMode:'api'` 通过假 fetch（现有 `githubRepo`/`insteadOf` 机制）捕获 PR 正文，断言含 `## SDD 文档变更`、feature 路径、修改/新建与文档文件，仍 `draft:true`、只推 `fix/issue-1` 分支、不推 main、不合并；无 SDD/关闭/旧 001 记录的正文没有该小节且 001 流程不回归；`compare-link` 行为保持 001、没有额外正文；旧 `pr_ready`/已有 PR 的幂等早退成功。
- [x] T034 [P] [US3] 在 `test/pipeline-view.mjs` 追加 `sddChangesForDisplay`（或等价导出）用例（先红）：仅当 `sddChanges.analysisId===pipeline.analysisId` 且 `sddChanges.fixCommit===pipeline.fixCommit` 时返回当前 features/files 供展示；缺字段/旧 001 记录/旧 analysisId/旧 fixCommit/空 features 返回空展示且不抛错；动作标签仍映射修改/新建；旧记录继续只读展示旧摘要而不把 stale `sddChanges` 当作本次结果。

### Implementation for User Story 3

- [x] T035 [P] [US3] 在 `src/client/configModel.ts` 的 `autofix` tab「开关与分析」组的 `autoFix.autoAnalyze` 之后新增 `autoFix.sddMode` 的 `select` 字段：label「SDD 模式」，options 为 `auto`「自动检测（默认）」、`off`「关闭」、`on`「强制开启」，hint 说明 auto 按 `.specify/` 检测、off 不读/不写/不要求 SDD、on 强制写 `specs/` 但不自动创建 `.specify/`，配置修改按 volatile 只影响之后开始的分析。仅改字段元数据，不改 `ConfigPanel.tsx`、其他 tab/校验或默认值来源（默认由 Host schema/snapshot 提供）。
- [x] T036 [US3] 在 `pipelineModel.js` 的 `publishGate(pipeline, options)` 中增加 SDD 门：保留最前面的 `prNumber&&prUrl` 与既有非 api `pr_ready` 幂等早退，再保留/执行 001 的 `fixed` 拒绝、`verified`/`verify_partial`、verification 匹配重算与 partial 确认规则；在返回 ok 前若 `pipeline.sdd?.enabled===true`，要求 `pipeline.sddChanges` 存在且 `SddChanges.analysisId===pipeline.analysisId`、`SddChanges.fixCommit===pipeline.fixCommit`、`SddChanges.features.length>0` 且 features 的 `{path,action}` 集合等于当前 `pipeline.brief.featurePaths`；否则返回可读 `{ok:false,message:'缺少当前修复提交的 SDD 文档变更记录，请重新修复'}`。`sdd` 缺省（旧 001）不加此门；不改 `computeVerdict`/测试命令/人工确认或 `publishFix` 流程。
- [x] T037 [US3] 在 `pipelineModel.js` 的 `buildPullRequestBody` 中、仅在 `pipeline.sddChanges` 存在且 `analysisId===pipeline.analysisId`、`fixCommit===pipeline.fixCommit` 时插入「## SDD 文档变更」小节：每行中文动作标签（`modify→修改`、`create→新建`）、反引号 feature path 与对应 `files` 仓库相对路径列表，顺序沿用 `features`，长列表可截断但不得输出 `undefined`；其他情况不输出标题（不留空小节）。保持 001 的问题/分析摘要/规格/验证/修复/改动文件/偏差等章节和顺序事实不变，`fixFiles` 仍列全部文件，偏差不含允许 SDD 文档；输出继续走现有 redactor/`scrubSecrets` 管线，不新增依赖。
- [x] T038 [P] [US3] 在 `index.js` 的 `verificationBrief` 中仅当 `pipeline.sdd?.enabled===true` 时追加 SDD 只读核对信息：目标 features 及动作、`pipeline.sddChanges.features` 的文档文件列表（缺失/当前代次不匹配不伪造），并明确“验证只读，不得修改/新建/删除任何文件，尤其不得写 `specs/`/`.specify/`；文档语义一致性可核对，但写入只允许此前的用户点击修复”。不改变验证报告字段、`validateVerificationReport`、`computeVerdict`、测试规则或现有只读快照恢复流程；关闭时保持 001 prompt。
- [x] T039 [P] [US3] 在 `src/client/pipelineView.ts` 新增并导出 `sddChangesForDisplay(pipeline)`（或等价展示纯函数）：仅返回当前 `analysisId` 且 `fixCommit` 匹配的 `sddChanges.features`（含 `path`/`action`/`files`/`created`，动作中文标签），旧 001/缺失/stale/空 features 返回空；不读配置、不重新 git 校验，渲染数据与 `contracts/sdd-contract.md` C8 一致。
- [x] T040 [US3] 在 `src/client/IssuePanel.tsx` 的 `PipelineBlock` 中展示修复后的 SDD 结果：成功时从 `sddChangesForDisplay` 显示 feature 路径、修改/新建动作与文档文件列表；失败时显示 `sddViolations` 的文件与可读原因（含缺必需文档）；stale/旧记录不显示，旧字段展示不受影响；不把 `brief.candidates` 或 repair 请求体当作写入授权，不改变按钮动作/HTTP 请求/现有验证与修复报告区块。

**Checkpoint**: `node test/settings-model.mjs`、`node test/pipeline-model.mjs`、`node test/smoke.mjs`、`node test/pipeline-view.mjs` 全绿；`pnpm typecheck` 通过。SDD 设置、验证只读展示、发布门、API PR 正文与面板结果均离线覆盖。

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: 质量门、真实构建产物、文档真实性与真实环境验证边界。真实环境任务不得用假会话结果冒充已验证。

- [x] T041 运行 `pnpm test`（四个离线脚本全部通过）与 `pnpm typecheck`；记录 smoke / settings-model / pipeline-model / pipeline-view 的实际通过条数与总数，修复发现的问题后从头重跑；确认既有 001 用例全部仍通过且无网络/真实会话依赖。
- [x] T042 运行 `pnpm build` 重新生成 `dist/client.js`（不得手改）；确认构建守卫通过、无 `process.env` 残留、React 仍走已声明 external、无新依赖/未声明 external，且 `dist/client.js` 相对 `src/` 有对应变化；不提交 `dist/vite/`、`dist/client.bundle.cjs` 等中间产物，保留生成结果供 T048 纳入实现提交。
- [x] T043 [P] 更新 `docs/CONFIGURATION.md` 自动修复表：新增 `autoFix.sddMode` 行（默认 `auto`，`auto`/`off`/`on` 语义、`on` 不创建 `.specify/`、volatile 仅影响下一次分析）；不改其他配置说明。
- [x] T044 [P] 更新 `docs/AUTO-FIX.md`：说明 `sddMode` 与分析时快照、分析简述/详情、只读证明、只有点击修复才写 SDD 文档、modify/create 与守护路径/历史规则、重试授权、SDD 失败不进入验证/发布、验证只读、发布门与 API PR「SDD 文档变更」、旧 001 兼容；补充已知限制（提示词+事后快照而非 OS 沙箱、标题保留/tasks 追加是机械下限、目标 tag 需含 `.specify/`），不把真实环境未测项写成已验证。
- [x] T045 [P] 更新 `docs/STATUS.md`：按 T041 实际输出更新四个测试脚本条数/总数与已执行命令；记录本功能的离线已验证范围与真实环境未验证项（真实 DSH 会话/面板视觉/真实点击/目标 tag 与 PR 正文需按 quickstart §3，未做则写「未验证」+方法）；更新配置字段计数/说明，加入新限制（只读与历史校验非语义级、无 OS 沙箱、只读会话改后还原不可发现、`.specify/scripts` 不执行、旧记录不迁移）；不删除 001 已验证事实，不虚报手动验证结果。
- [x] T046 [P] 更新 `docs/DEVELOPMENT.md` 的仓库/测试/配置说明：四个离线测试脚本与字段计数 `4/7/12`、`autoFix.sddMode`、SDD 测试 fixture/假会话约定、构建产物 `dist/client.js` 必须由 `pnpm build` 生成并提交（以实际条数为准）；补充 002 的验证入口引用，保持其他结构说明准确。
- [x] T047 [P] 审核并仅按需要更新 `README.md` 中受影响的自动修复事实：分析简述/SDD 模式设置、分析只读/点击后写 SDD 文档、发布门与 PR 展示、测试数量（若该文件仍引用）；不写未实测的真实环境结论，不改无关章节。
- [x] T048 最终差异审计并提交实现：确认改动仅限允许文件（含本 `tasks.md`、源码、测试、文档、由 `pnpm build` 生成的 `dist/client.js`）；不修改 `spec.md`/`plan.md`/研究/契约/quickstart/checklist，不改 `package.json`/锁文件/构建守卫/路由/状态机，不提交 `.env`/凭据；核对测试结果与文档数字一致，提交采用仓库约定 `type(scope): 中文摘要`（若未实际跑真实验证，不勾选真实环境任务）。

### Manual / Real Environment Validation (not in `pnpm test`)

> 以下任务只能由真人在真实 DSH + 目标仓库 + GitHub 环境执行；执行前一律视为「未验证」。步骤与前置条件以 [quickstart.md](./quickstart.md) §3 为准，不得用离线假会话替代证据。

- [ ] T049 准备真实环境（按 `specs/002-sdd-doc-sync/quickstart.md` §3，目标仓库 `agent-usage-statistics` 与本地 DSH profile）：确认插件为仓库链接、`autoFix.enabled=true`、`repoUrl`/`testCommand`/`prMode=api` 等已配置；确认测试 tag 已实际包含 `.specify/` 与基线 `specs/001-usage-dashboard`/`specs/002-tool-failure-insights` 文档（若当前 tag 不含，先在目标仓库按其流程更新 tag）；使用一个**未发布**测试 issue（不复用已有 PR 的 #7），记录基准 `baseSha` 并在设置页确认「SDD 模式」显示自动检测（默认）；前置不满足时不继续冒充实测。
- [ ] T050 真实分析验证（按 quickstart §3 第 2 步）：在面板点击测试 issue「分析」，检查简述默认显示分析结果、方向和 feature 路径的修改/新建标签，展开「分析详情」可看完整 spec/plan/证据/步骤；分析完成后在目标 worktree 执行 `git status --porcelain` 应为空、`git rev-parse HEAD` 等于基准 `baseSha`，`.specify/` 与 `specs/` 无内容/状态变化；记录真实面板证据与结果。
- [ ] T051 真实修复验证（按 quickstart §3 第 3 步）：审阅简述后点击一次「修复」，检查修复会话按目标 `modify`/`create` 更新/新建 `spec.md`/`plan.md`/`tasks.md`（tasks 只追加、不删除历史、不碰 `.specify/**`/其他 feature/checklists）且代码/测试与文档在同一个插件生成的 fix commit；确认成功时进入独立验证，若路径/越权不合法则应 `fix_failed` 并显示可读原因且不进入验证/发布；记录提交 `git show --name-only` 等证据。
- [ ] T052 真实验证与发布展示（按 quickstart §3 第 4 步）：走完真实独立验证（`verified` 自动发布或 `verify_partial` 人工确认后发布），用 `gh pr view <N> --json body`（或 GitHub API）检查正文含「SDD 文档变更」、feature 路径、修改/新建和文档文件列表；确认 PR 仍为 draft、未推 main、未自动合并；核对验证阶段没有写文档；记录真实 PR 链接与正文证据。
- [ ] T053 真实边界抽查（按 quickstart §3 第 5 步）：在相应测试仓库/记录上验证 `sddMode=off` 时分析/修复不读取、不要求、不写 SDD 文档且面板不展示；`sddMode=on` 且无 `.specify/` 时只写 `specs/` 文档而不创建 `.specify/`；旧 001 记录（无 brief）仍能展示旧字段但修复按钮/入口不可用，重新分析后才可修复；记录每个场景结果，不把未执行项称作通过。
- [ ] T054 汇总结论到 `docs/STATUS.md` 与实现 PR：仅将 T049–T053 中实际执行并留有证据的项写成已验证，注明日期、目标仓库/issue/PR 与环境；未执行/无证据的面板视觉、真实点击、真实 Windows git 行为等继续写「未验证」及后续验证方式；将实际测试计数、已知限制和人工验证结果与 T041–T047 的文档更新交叉核对。

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: 无依赖，可立即开始；T001/T002 均只读核对。
- **Foundational (Phase 2)**: 依赖 Setup；**阻塞所有用户故事**。T003/T004/T005 可并行。
- **User Story 1 (Phase 3)**: 依赖 Foundational；不依赖 US2/US3，是 MVP。
- **User Story 2 (Phase 4)**: 依赖 Foundational 与 US1 的 `brief`/`sdd` 快照/`report` 结果（修复目标必须来自已校验报告）；验证/发布展示不是其前置，但它的 `fix_failed`/`verifying` 结果供 US3 消费。
- **User Story 3 (Phase 5)**: 依赖 Foundational；设置 UI 只依赖 Host schema/类型，验证展示/发布门/PR 正文与面板修复结果依赖 US2 的 `sddChanges` 与 fix 收尾；旧 001 发布行为必须保持。
- **Polish (Phase 6)**: 依赖 US1+US2+US3 完成；T041/T042 在所有实现之后，T043–T047 在 T041 之后（使用实际测试条数），T048 最后；T049–T054 是真实环境人工任务，不属于离线质量门。

### Task-Level Critical Dependencies

- **Foundational**: T003 的配置默认/归一化供 T011/T013/T027 使用；T004 的类型供 T016/T034/T035/T039/T040 使用；T005 的 `validateBrief` 供 T006 测试和 T015/T027 实现使用。
- **US1 tests → implementation**: T006 验证 T005；T007/T016/T017 共享 brief 展示/门禁；T008 是所有 smoke 新场景（T009/T010/T020–T024/T032/T033）的 harness 前置；T009/T010 依赖 T011–T015 才能转绿。T011（Host 助手）与 T016（客户端纯函数）可并行；T012→T013，T013 依赖 T003/T011；T014 独立于 T015 的工具部分；T015 依赖 T003/T005/T011/T014；T017 依赖 T016/T004。
- **US2 tests → implementation**: T018/T019 验证 T025/T026；T020 验证 T027（也覆盖 US1 T015 的旧记录拒绝）；T021/T022/T023/T024 依赖 T008 及 T027–T029 后转绿。T025/T026 纯函数可先于 T029；T027 依赖 T015/T011；T028 依赖 T020 的目标来源（存储的已校验 brief）；T029 依赖 T025/T026/T027/T028。T027/T028/T029 都改 `index.js`，必须顺序执行。
- **US3**: T030 验证 T035，T031 验证 T036/T037，T032 验证 T038，T033 验证 T036/T037 及 US2 T029 的集成结果，T034 验证 T039；T040 依赖 T039/T035 的类型/展示助手。T035（`configModel.ts`）、T038（`verificationBrief`）、T039（client 展示纯函数）可并行，T036/T037 同文件顺序，T040 最后改列表面板。
- **Polish**: T041→T042→T048；T041 后 T043–T047 可并行；T048 需等待全部文档、构建和审计完成。真实环境 T049→T050→T051→T052→T053→T054 顺序执行，未执行的前置不得写为已验证。

### Parallel Opportunities

- Setup：T002 可与 T001 的基线阅读并行，均不改源码。
- Foundational：T003（`index.js`）、T004（`src/client/types.ts`）、T005（`pipelineModel.js`）互不冲突，可并行。
- US1：T006（`test/pipeline-model.mjs`）、T007（`test/pipeline-view.mjs`）、T008（`test/smoke.mjs`）可并行编写；T011（`index.js` Host 助手）与 T016（`pipelineView.ts`）分属不同文件，可并行实现。
- US3：T030（settings 测试）、T031（模型测试）、T032（smoke 测试）、T034（view 测试）可并行；T035（`configModel.ts`）、T038（`index.js` verification prompt）、T039（`pipelineView.ts`）可在实现阶段并行。
- Polish：T043–T047 各自修改独立文档，可在 T041 拿到实际测试数字后并行。

---

## Parallel Example

```text
# Foundational（三个文件互不依赖）
T003 [P] config sddMode / resolveConfig in index.js
T004 [P] SDD types in src/client/types.ts
T005 [P] validateBrief / validateFeaturePath in pipelineModel.js

# US1 测试准备（不同测试文件）
T006 [P] [US1] validateBrief tests in test/pipeline-model.mjs
T007 [P] [US1] brief/button tests in test/pipeline-view.mjs
T008 [P] [US1] SDD fixture/harness brief updates in test/smoke.mjs

# US1 实现（不同文件）
T011 [P] [US1] detectSddContext + base path validation in index.js
T016 [P] [US1] briefIsCurrent/briefFeatures + panelActions gate in src/client/pipelineView.ts

# US3（不同实现文件）
T035 [P] [US3] sddMode select in src/client/configModel.ts
T038 [P] [US3] SDD context in verificationBrief in index.js
T039 [P] [US3] sddChangesForDisplay in src/client/pipelineView.ts
```

---

## Implementation Strategy

### MVP First (US1 Only)

1. 完成 Setup 与 Foundational（配置默认值、类型、`validateBrief`）。
2. 完成 US1：SDD 检测快照、只读分析 prompt、强制 `brief`/基准路径/只读快照、简述/详情面板和旧记录门禁。
3. 独立运行 T006–T010 对应脚本与 `pnpm typecheck`，确认只读、路径校验和旧记录可读；此时不修改目标 SDD 文档、不新增修复写入。
4. 这是最小可交付：用户已能在点击修复前审阅 SDD 影响且分析没有写副作用；后续 US2 才引入文档写入。

### Incremental Delivery

1. US1 通过后，实现 US2 的纯分类/历史规则、修复门、上下文 prompt、git 收尾与重试；先跑模型/smoke 的 US2 用例，确认受保护路径不进入验证/发布。
2. 再实现 US3：设置 UI/计数、验证只读上下文、发布门、PR 正文与面板 SDD 结果；跑四脚本和类型检查。
3. 最后 Polish：实际质量门、`pnpm build` 重建 `dist/client.js`、同步文档、审计差异并提交。
4. 在真实环境按 T049–T054 人工验证；未实际执行的项必须继续标「未验证」，不得为完成清单而勾选。

### Delivery Rules

- 不新增运行时依赖、HTTP 路由、pipeline 状态；不调用目标仓库 `.specify/scripts`；不修改 `.specify/memory/constitution.md`、`.specify/templates/**`、`.specify/scripts/**` 或 `specs/<其他 feature>/**`；不破坏「不会推 main/不会自动合并」边界。
- 测试必须离线可重复；真实 DSH/面板/PR 验证与离线测试记录分开。实现后改了 `src/` 必须运行 `pnpm build` 并把重新生成的 `dist/client.js` 纳入实现提交（由 T042/T048 完成）。
- 只有实际通过并留下证据的任务才能勾选；本章所有任务在实现前保持 `[ ]`。
