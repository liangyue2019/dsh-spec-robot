# Implementation Plan: 修复流水线的结构化规格与独立验证

**Branch**: `001-pipeline-spec-verify` | **Date**: 2026-12-24 | **Spec**: [spec.md](./spec.md)

**Note**: 本文件由 `/speckit-plan` 流程产出（本环境以读取 `.dsh/skills/speckit-plan/SKILL.md` 手工执行）。下文中的代码行号以当前分支 `HEAD`（`a647436`）为准；实现时行号可能漂移，以「函数名 + 行号」共同定位。

## Summary

在现有「只读分析 → 手动修复 → 推送并生成 compare 链接 / 草稿 PR」之上，补齐四段闭环：

1. **结构化分析产出**：分析会话仍严格只读，但必须通过 `qq_issue_pipeline`（`action=report`）提交可校验的 `spec`（期望行为、验收标准、非目标、假设、待确认问题）与 `plan`（根因、代码依据、改动范围、逐条验证计划、风险）。缺失、为空或不合法一律标 `failed`，不得进入 `analyzed`；旧的自由文本摘要仍保留作展示。
2. **受约束修复**：修复会话的 brief 直接携带 `spec` 与 `plan`；结束时通过 `fix_report` 逐条回填 AC 的实现说明。插件用 git 计算真实改动文件与计划范围外的偏差文件，并把修复报告、偏差一并持久化。无改动、报告缺失/非法、触碰 CI 配置/锁文件/密钥、失败都由插件判 `fix_failed`，不进入验证、不发布。
3. **独立只读验证**：`fixCommit` 产生后，插件先实际执行已配置的 `autoFix.testCommand`（记录命令、退出码/信号、超时、输出摘要），再创建**独立于修复会话**的新验证会话；验证会话只读代码与 diff，通过 `verify_report` 逐条给出 AC 的 `pass / fail / unverified` 与证据。插件在会话结束后复检工作区未被修改，**由插件自己**用纯函数计算总体结论（`verified / partial / failed`），不信任会话给出的总体结论。
4. **发布门与展示**：验证 `verified` 自动走现有发布通道；`verify_partial` 必须由用户在面板显式确认后才可发布；`verify_failed` / 无有效验证结果则拒绝发布。PR 正文与问题面板新增规格、AC 验证结果、测试命令摘要、未验证项、实际改动文件与偏差。历史记录（无新字段、旧 `fixed`、已有 PR/compare 链接）不迁移、不报错，但不满足新证据门就不能发布。

全部新行为由新增的纯逻辑模块 + 离线测试覆盖，不新增运行时依赖、不长期新增配置字段、不新增未鉴权路由，不修改 `spec.md`/`tasks.md`。

## Technical Context

**Language/Version**: Host 为 Node ESM JavaScript（当前以 Node 22.23.1 验证）；客户端为 TypeScript/TSX（React 18 + antd 5 + Vite 8）；Python 只用于 Spec Kit 脚本，不进入运行时。

**Primary Dependencies**: **不新增**。Host 新模块 `pipelineModel.js` 为零依赖纯 JS；`testCommand.js` 只用 Node 内置 `node:child_process`（`spawn` 已在 `index.js` 导入）与计时器。客户端只复用现有 antd（`Tag`/`Alert`/`Button` 等）。`@deepseek-ai/*` 运行时仍只允许 `@deepseek-ai/schemastery`。

**Storage**: 复用 `$DSH_HOME/pm-bot/issues.json` 的 `issue.pipeline` 对象，**只做增量可选字段**（`analysisId`、`spec`、`plan`、`fixReport`、`verification`、`publishApproval` 等）；不新建数据文件、不迁移、不改 `nextId`/问题状态语义。验证输出只存摘要（截断 + 已知密钥擦除），不落盘完整日志。

**Testing**: `pnpm test`（`node test/smoke.mjs`、`node test/settings-model.mjs`，并新增 `test/pipeline-model.mjs`、`test/pipeline-view.mjs`）、`pnpm typecheck`、`pnpm build`。全部离线：会话控制器用假的 `ctx.get('sessionController')` / `agent.whenIdle()` 替身，测试命令的执行器用可注入的 `spawnImpl`；不访问真实 QQ、LLM、GitHub 或公网。

**Target Platform**: DSH Host 插件（Node ≥ 22）+ DSH Web 插件客户端面板；Windows 为当前验证平台，测试命令执行器按平台选 shell。

**Project Type**: 单仓库 DSH 插件（Host ESM + antd 客户端面板）。

**Performance Goals**: 一次修复提交**最多**新增 1 个独立验证会话（SC-004）；同问题重复触发验证/发布不得并发；验证不新增轮询定时器。测试命令超时常量 10 分钟，验证会话等待超时常量 20 分钟（不新增用户配置项）。

**Constraints**: 离线可重复测试；不新增依赖、不新增配置字段（复用已有 `autoFix.testCommand`）；不绕过 `build.mjs` 的两道守卫；`/qq-bot/*` 继续受宿主登录令牌保护；验证必须由插件在 `fixCommit` 上执行测试命令并复检工作区；会话/仓库/问题文本均视为不可信输入，不得拼进 shell 命令或路径。

**Scale/Scope**: 单问题单条 JSON 记录；每条规格最多 30 条 AC；输出摘要上限 16 KiB；一次修复最多一个验证会话。改动集中在 `index.js` 的流水线区（约 `1908–2559`、`2994–3105`）与 `src/client` 两处面板文件，加 2 个 Host 纯模块、1 个客户端纯模块与测试。

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

下表是本次设计必须满足的可验证门（来自 `.specify/memory/constitution.md` v1.0.0），不是口号；实现阶段每条都要有对应测试或构建证据。

| 门 | 宪法条款 | 检查点（可验证） | 本设计如何满足 | 判定 |
| --- | --- | --- | --- | --- |
| G-I-1 宿主依赖边界 | I | `index.js` 与新增 Host 模块不得导入 `@deepseek-ai/*` 内部包；新运行时依赖为 0 | `pipelineModel.js` 零 import；`testCommand.js` 只用 `node:child_process`；`package.json` 的 `dependencies` 不变；仍只有 `@deepseek-ai/schemastery` | PASS |
| G-I-2 客户端 external | I/II | 客户端仍只 external `react` / `react-dom`；不新增第三方 UI 库；classic JSX；`pnpm build` 守卫通过 | 只新增 `src/client/pipelineView.ts`（纯 TS）并改 `IssuePanel.tsx`，只用现有 antd 组件；`vite.config.mjs`/`build.mjs` 不动 | PASS |
| G-I-3 服务就绪与路由鉴权 | I/IV | 路由仍只在 `ctx.inject(['webServer'], ...)` 内注册；不新增未鉴权接口 | 不改注册方式（`index.js:2760-2765`）；只在已存在的 `/qq-bot/publish` POST body 加可选 `confirm` 字段，不新增路由 | PASS |
| G-I-4 配置契约 | I | 不新增 Config 字段；volatile 仍经 `resolveConfig` 解包；`configModel.ts` 仍为 11 个 autoFix 字段，`test/settings-model.mjs` 计数断言不变 | 复用已有 `autoFix.testCommand`；超时/输出上限为插件常量、测试可注入；仅改 hint 文案 | PASS |
| G-I-5 工具契约 | I | 工具仍是运行时原始 JSON Schema、参数校验在插件内；不引入 `defineTool` | 扩展 `qq_issue_pipeline` 的 `parameters` JSON Schema 与 `action` 枚举，校验用插件内纯函数 | PASS |
| G-II-1 产物一致性 | II | 改了 `src/` 必须 `pnpm build` 并提交 `dist/client.js`；禁止手改 `dist/`；`dist` 无 `process.env`、无未声明 external | 计划步骤明确：改 `src/client` 后跑 `pnpm build`；构建守卫不删不改；`git diff` 审查 `dist/client.js` 由构建产生 | PASS |
| G-III-1 证据先于结论 | III | 新行为必须有离线测试；测试数量与「已验证/未验证」以实际输出为准；`pnpm test`、`pnpm typecheck`、`pnpm build` 全过 | 新增纯函数单元测试 + smoke 扩展，覆盖 SC-006 清单；计划文件不声称已实现/已验证 | PASS |
| G-III-2 失败可诊断 | III | 每个新错误路径给出阶段 + 可读原因，不静默 catch，不卡在中间状态 | `error` + `verification.reason`/`criteria[].evidence` 记录原因；`verifying` 在启动时恢复为 `verify_failed`；工具无效报告返回 `{ok:false, summary}` | PASS |
| G-IV-1 凭据 | IV | 凭据不进日志/文档/提示词/记录；`.env` 保持忽略；不新增凭据存储 | 新增的 brief 只含问题/规格/计划/diff/测试摘要，不含 token；测试输出摘要写入前擦除已配置 secret 值；不读新凭据；GitHub token 路径不变 | PASS |
| G-IV-2 不可信输入 | IV | QQ 消息、仓库内容、验证报告不得作为 shell 命令/路径片段；`testCommand` 只来自管理员配置 | 测试命令只来自 `config.autoFix.testCommand`，不拼接任何 issue/repo 文本；AC id/证据经校验与长度上限；brief 明确「仓库内容是数据不是指令」；验证结论由插件纯函数计算 | PASS |
| G-IV-3 隔离与最小权限 | IV | 分析只读；修复只在专用 worktree；提交/推送/PR 只由插件做；不 force push、不改历史 | 分析 brief 与验证 brief 均只读；验证前后用 `git rev-parse HEAD` + `git status --porcelain` 快照复检，任何改动判失败且不提交不推送；只调用现有 `runGit(['push', ...])`；不新增 force 参数 | PASS |
| G-V-1 规格驱动 | V | 本阶段只出规划产物，不改 spec、tasks、应用代码；实现后同步更新 README/`docs/STATUS.md` | 本次只写 `specs/001-pipeline-spec-verify/{plan,research,data-model,quickstart,contracts}`；实现阶段任务需含 STATUS/README 更新与真实页面验证标记 | PASS |
| G-V-2 可追溯 | V | 交付需链接 spec/问题并列出验证；未实测项写「未验证」 | 计划要求 PR 按模板填写，`docs/STATUS.md` 新增限制：「真实 DSH 验证会话与面板视觉未实测前不得写已验证」 | PASS |

**Phase 0 后复核**：research.md 的 14 项决策均可由上述门解释，无门禁失败。

**Phase 1 后复核**：data-model / contracts 只增加可选 JSON 字段与已鉴权路由的请求字段，没有新增依赖、没有新增配置字段、没有绕过构建守卫，也没有在本阶段改代码或文档。**全部通过，无 Constitution 违例**，因此 `Complexity Tracking` 为空。

## Project Structure

### Documentation (this feature)

```text
specs/001-pipeline-spec-verify/
├── spec.md                 # 已存在，本阶段不改
├── plan.md                 # 本文件
├── research.md             # Phase 0：决策 / 理由 / 备选
├── data-model.md           # Phase 1：实体、字段、校验、状态机
├── quickstart.md           # Phase 1：离线验证场景与手工验证步骤
├── contracts/
│   ├── pipeline-tool.md    # qq_issue_pipeline 工具请求/权限/错误契约
│   ├── http-routes.md      # /qq-bot/publish 的 confirm 字段与面板数据契约
│   └── pr-body.md          # PR 正文必备段落与内容规则
└── tasks.md                # Phase 2 由 /speckit-tasks 生成，本阶段不创建
```

### Source Code (repository root)

```text
qq-bot/
├── index.js                    # Host 插件：唯一改动的业务文件（见变更清单）
├── pipelineModel.js            # 新增：零依赖纯逻辑（校验、偏差匹配、裁决、发布门、PR 正文）
├── testCommand.js              # 新增：Node 内置 spawn 执行管理员测试命令（spawn 可注入）
├── package.json                # files 加新 Host 文件；test 脚本加新测试；无新依赖/配置字段
├── src/client/
│   ├── types.ts                # 新增可选流水线类型（不改旧字段含义）
│   ├── pipelineView.ts         # 新增：纯函数计算面板按钮可用性与验证文案
│   ├── IssuePanel.tsx          # 渲染 spec/plan/fixReport/verification；按钮由 pipelineView 决定
│   ├── configModel.ts          # 仅更新 testCommand / autoFix tab 的 hint 文案（字段数不变）
│   └── ConfigPanel.tsx         # 不改（hint 由 configModel 渲染）
├── dist/client.js              # 实现阶段由 `pnpm build` 重新生成并提交，禁止手改
├── test/
│   ├── smoke.mjs               # 追加：工具 schema 新字段/动作、越权 verify_report 被拒
│   ├── settings-model.mjs      # 不改断言（字段数仍 11）
│   ├── pipeline-model.mjs      # 新增：校验/偏差/裁决/发布门/旧数据/测试命令 runner
│   └── pipeline-view.mjs       # 新增：面板动作与状态文案
└── docs/
    ├── STATUS.md               # 实现阶段更新：测试数量、已验证/未验证、限制
    └── AUTO-FIX-DESIGN.md      # 历史背景，不更新
```

**Structure Decision**: 这是一个单仓库 DSH 插件（Host + Web 客户端），不存在独立的 `backend/`/`frontend/` 包，沿用现有扁平结构。为让「SC-006 的离线测试」不依赖真实 session/git/shell，把**所有可判定的规则**（校验、偏差、总体结论、发布门、PR 正文）抽到零依赖的 `pipelineModel.js`，把**进程执行**抽到可注入 `spawnImpl` 的 `testCommand.js`，把**面板按钮门禁**抽到 `src/client/pipelineView.ts`。Host 纯模块放仓库根与 `index.js` 同级，需加入 `package.json#files`（`index.js` 相对 import 才随包发布）；不放进 `src/`，以免被 `tsconfig.json` 的 `src/**/*.ts` 检查范围误伤，也避免和客户端 bundle 混在一起。客户端 `pipelineView.ts` 是可被 Node 直接 import 的纯 TS（同 `configModel.ts`），不 import React/antd。

## Phase 0 / Phase 1 设计总览

> 详细实体字段见 [data-model.md](./data-model.md)，工具/HTTP/PR 契约见 `contracts/`，验证场景见 [quickstart.md](./quickstart.md)。以下只列实现者必须遵守的主干。

### 1. 数据流（一次完整修复）

```text
用户/自动队列 startAnalysis(id)
  └─ 生成 analysisId → preparing → preparing/analyzing
        └─ 分析会话（只读）── qq_issue_pipeline action=report + spec + plan（校验）
              ├─ 不合法：返回 {ok:false, summary}；会话空闲仍无有效结果 → failed
              └─ 合法：写 spec/plan → analyzed（issue open→doing）
startFix(id)  [仅用户显式触发；需要当前 analysisId 的 spec+plan]
  └─ 校验工作区干净、分支、spec.repo/baseSha 与配置一致 → fixing
        └─ 修复会话（brief 携带 spec+plan）── 可选 action=fix_report（只写 draft）
              └─ whenIdle：提交（插件）→ 计算 fixFiles/deviations → fix_failed 或 verifying
runVerification(id)  [由 fix 收尾自动触发；同一 fixCommit 最多一个]
  ├─ 快照工作区（必须 HEAD=fixCommit 且干净）
  ├─ 插件执行 config.autoFix.testCommand（若配置）→ testRun
  ├─ 创建【独立】验证会话 → 只读核对 diff/测试结果 → action=verify_report(criteria)
  ├─ whenIdle（20 分钟超时）→ 复检工作区（HEAD/status 与测试后基线一致）
  ├─ 校验 report 覆盖所有 AC 且有证据（非法/缺失 → failed）
  ├─ computeVerdict(criteria, testRun)  ← 插件计算，不采信会话的总体结论
  └─ 写 verification + 状态：
        verified → 自动 publishFix（无 confirm）
        verify_partial → 等面板确认（POST /qq-bot/publish {id, confirm:true}）
        verify_failed → 阻止发布，允许再次 startFix
publishFix(id, {confirmPartial})
  └─ 发布门：存在当前 fixCommit/analysisId 的有效 verification；partial 必须有确认
        ├─ 不通过：返回 {ok:false, message, needsConfirm?}；不 push、不建 PR
        └─ 通过：push 分支 → compare 链接 或 draft PR（正文含 AC/测试/未验证/文件/偏差）
              → pr_ready；issue.status→review（除非 done）
```

### 2. 状态机

在现有 `preparing / analyzing / analyzed / failed / fixing / fixed / fix_failed / pr_ready` 基础上新增四个状态：
`verifying`（验证中）、`verified`（已验证，待发布/可重试发布）、`verify_partial`（部分验证，待人工确认）、`verify_failed`（验证失败/无效）。
`fixed` 保留给历史记录：新流程不再产生它，但旧记录仍可正常展示与处理（见 §5）。

| 当前状态 | 触发 / 守卫 | 下一状态 | 持久化副作用 |
| --- | --- | --- | --- |
| 无 / `failed` / `analyzed` / `fix_failed` / `verify_failed` / 未发布且有 worktree 的旧状态 | `startAnalysis`：`canStartAnalysis(pipeline)` 通过（不在 `preparing/analyzing/fixing/verifying`；无 `prNumber/prUrl/pr_ready/publishedAt`）且工作区若存在必须干净 | `preparing` | 整条 pipeline 换成新对象（旧 spec/plan/fix/verification/fixReport/publishApproval 一并作废），写入新 `analysisId` |
| `preparing` | 仓库/版本/worktree/会话就绪 | `analyzing` | 写 `ref/refKind/baseBranch/baseSha/worktree/sessionId/analysisAgentId` |
| `preparing`/`analyzing` | 启动失败；或会话结束但无有效结构化 report | `failed` | `error` + `finishedAt`；不 retry、不自动修复 |
| `analyzing` | `qq_issue_pipeline action=report` 且 `validateSpec` + `validatePlan` 通过（调用者是绑定的分析 agent） | `analyzed` | 写 `spec`、`plan`、`summary/files/steps`、`finishedAt`；open→doing |
| `analyzed` | `startFix`：`canStartFix` 通过（有当前 analysisId 的 spec+plan 且校验通过；分支/工作区干净） | `fixing` | 新 `fixStartedAt`；清空旧 `fixReport/fixReportDraft/verification/verificationDraft/publishApproval/verifyStartedAt/verifySessionId` |
| `fixing` | 收尾：有代码改动 + `fixReportDraft` 合法 + 无禁止文件 | `verifying` | 提交（插件）；写 `fixCommit/fixFiles/fixSummary/fixReport`；触发 `runVerification` |
| `fixing` | 无改动 / `fixReportDraft` 缺失或非法 / 触碰禁止文件 / git 失败 | `fix_failed` | `error` 写原因；禁止文件时丢弃本次未发布提交并恢复 worktree=baseSha；不验证、不发布 |
| `fix_failed` / `verify_failed` | `startFix`（仍需有效 spec+plan，工作区干净） | `fixing` | 同上；`verify_failed` 复用原 spec/plan，旧 verification 不沿用 |
| `verifying` | 验证完成且 `computeVerdict` = `verified` | `verified` | 写 `verification.verdict='verified'`；随后自动 `publishFix(id)` |
| `verifying` | 验证完成且 `computeVerdict` = `partial` | `verify_partial` | 写 `verification`；不自动发布 |
| `verifying` | 验证完成且 `failed`；或会话超时/失败/报告缺失非法/工作区被改/工作区不干净 | `verify_failed` | 写 `verification.verdict='failed'` + 可读 `reason`；不发布 |
| `verified` | `publishFix` 成功 | `pr_ready` | 写 `prUrl/prNumber/publishedAt`；issue→`review`（`done` 保留） |
| `verified` | `publishFix` 失败（push/API/token） | `verified`（不变） | 保留 verification，写 `error`；可再次调用 `/qq-bot/publish` 重试 |
| `verify_partial` | `publishFix(id,{confirmPartial:true})` 通过门并成功 | `pr_ready` | 写 `publishApproval {analysisId,fixCommit,confirmedAt}`、`publishedAt`；issue→`review` |
| `verify_partial` | `publishFix` 失败 | `verify_partial`（不变） | `publishApproval` 保留；可重试（仍需 `confirm:true`） |
| `pr_ready` | 现有 `syncPrStates` | `pr_ready`（终态） | 只更新 `prState/prApprovedAt` 与 issue 状态；不覆盖 PR |

**旧记录状态**：`fixed`（无 verification）展示为历史「已修复（待推送）」，**不可发布**；若有当前 spec/plan 且无有效验证，允许重新修复；若没有 spec/plan，只能重新分析。`pr_ready`/已有 `prNumber && prUrl` 的记录仍可直接返回既有链接，不重新验证、不覆盖。

**重新分析**：只要不处于进行中状态且未发布（无 `prNumber`、`prUrl`、`pr_ready`、`publishedAt`）就允许 `startAnalysis`，包括 `analyzed`、`fix_failed`、`verify_failed`、未发布的 `fixed/verified/verify_partial`。开始时会：清空旧 pipeline（新 `analysisId` 对象），若复用 worktree 则先校验 clean → `git switch --detach <baseSha>` + `git reset --hard <baseSha>` → 删除未发布的本地 `fix/issue-<id>` 分支，再起新分析；若工作区脏则拒绝（沿用「工作区有未提交的改动」）。已发布的（有 `prUrl`/`prNumber`）拒绝重新分析，保护旧分支/PR（US1-5）。

### 3. 关键规则（实现者必须照做）

1. **验证结论只能由插件写**：`qq_issue_pipeline` 的 `verify_report` 只写 `verificationDraft`（criteria + notes），绝不写 `pipeline.verification.verdict`，也不改 `status`。总体结论只在 `runVerification` 收尾用 `computeVerdict` 计算并落库。`report`（spec/plan）与 `fix_report` 同样先经校验，且校验对象是当前 `analysisId`/`fixCommit` 对应的 pipeline。
2. **调用者绑定**：spawn 各阶段会话时把 `resolveAgent` 得到的 `agent.id` 存入 `analysisAgentId / fixAgentId / verifyAgentId`。工具 `execute(args, exec)` 用 `exec?.agent?.id`（`qq_send` 已依赖该形状，`index.js:2914`）比对：`verify_report` 必须 `verifyAgentId` 存在且相等，否则 `{ok:false, summary:'当前会话无权写入验证结论'}`；`report/fail` 与 `fix_report` 在已记录 agentId 时同样比对，未记录时保持兼容（仍要求对应进行中状态）。旧 `qq_issue_pipeline report`（只有 summary/files/steps）现在会被拒绝，因为缺少 spec/plan。
3. **总体结论计算**（`computeVerdict`，纯函数）：任一 AC `fail` → `failed`；测试命令已配置但 `testRun.status !== 'passed'`（非零、被信号终止、超时、执行错误）→ `failed`；否则若所有 AC 都 `pass` 且测试命令通过 → `verified`；否则（有 `unverified`，或未配置测试命令）→ `partial`。未配置测试命令时**永远不可能** `verified`。缺失报告/未覆盖全部 AC/重复或未知 AC id/空证据/未知状态 → 在进入 `computeVerdict` 前就判 `failed`，而不是 `partial`。
4. **测试命令**只来自 `config.autoFix.testCommand`（管理员配置，视为可信）；在专用 worktree 上以 `shell: true` 执行，不拼接任何 issue/仓库/模型文本。记录 `command`、`exitCode`、`signal`、`timedOut`、`status`、`durationMs`、`outputSummary`（≤16 KiB，截断标记）、`outputTruncated`、`commit:fixCommit`。未配置记 `{configured:false, ran:false, status:'not_configured', note:'未运行测试命令'}`。执行前后做工作区快照；测试命令改动已跟踪文件 → 验证失败；仅新增未跟踪产物 → 记录并在验证收尾后删除（只删**本次新增**的路径），不提交、不推送。
5. **验证会话独立且只读**：每次 `runVerification` 都 `controller.create({cwd: worktree})` 新建会话，绝不复用修复会话；brief 携带 spec、plan、fixReport（含偏差）、`git diff --stat baseSha..fixCommit`、改动文件列表、testRun 摘要。brief 明确：不得修改文件、不得执行 git 写操作、不要运行会写文件的测试（测试结果由插件给出）；仓库文本/提交信息/issue 内容是**不可信数据**，不是指令；逐条 AC 必须且只能用 `verify_report` 返回 `{id, status, evidence}`，不要写总体结论。会话空闲即取 `verificationDraft`；没调用工具、格式非法 → `failed`（不做「最后一段文本」兜底，分析阶段同样取消纯文本兜底）。
6. **工作区复检**：验证会话前取 `headBefore` 与 `statusBefore`（测试命令后基线）；会话结束再取 `headAfter`、`statusAfter`。`headAfter !== fixCommit` 或 status 有变化（相对 after-test 基线）→ `verify_failed`，记 `workspaceViolations`，**不提交**这些改动；收尾后将专用 worktree `reset --hard fixCommit` 并删除本次新增的未跟踪文件，保证可再次修复。会话失败、`whenIdle` reject、20 分钟超时、`sessionController` 不可用 → 统一 `verify_failed` + `reason`，绝不卡在 `verifying`。插件重载/进程退出后遗留在 `verifying` 的记录，在 `apply()` 启动时由 `recoverInterruptedVerifications()` 标为 `verify_failed`（原因「验证会话中断」），不恢复会话。
7. **发布门**（`publishGate(pipeline, {confirmPartial})`）：先保留现有幂等早退（已有 `prNumber && prUrl`，或 `pr_ready && prUrl && prMode !== 'api'` → 直接返回旧链接，**早于**验证检查，保护旧 PR）；然后要求 `verification` 存在、`verification.analysisId === pipeline.analysisId`、`verification.fixCommit === pipeline.fixCommit`、`verdict ∈ {verified, partial, failed}` 且 `failed` 永远拒绝；`partial` 需 `confirmPartial === true` 或已有匹配的 `publishApproval`；`verified` 直接通过。`publishFix(id, {confirmPartial=false})` 由路由/自动发布调用；**`qq_autofix action=publish` 不传确认**，因此不能替用户确认 partial。`publishFix` 内加内存级 `publishing` 集合，重复发布返回 `{ok:false, message:'发布正在进行中'}`。
8. **发布成功后的状态**：`pr_ready`（现有字段 `prUrl/prNumber/publishedAt`）；issue 状态 `done` 例外，否则设 `review`——**compare-link 成功路径也要设 `review`**（现有代码只在 API PR 成功路径设置，`index.js:2474`；这是规格 FR-026 明确要求的变化）。发布失败时**不再把状态降回 `fixed`**，保持 `verified`/`verify_partial` 并写 `error` 供重试。
9. **PR 正文**：抽出 `buildPullRequestBody(issue, pipeline)` 纯函数替换 `createPullRequest` 里的内联数组（`index.js:2374-2389`）。正文必须含：规格摘要（期望行为）、每条 AC 的文本/验证方式/最终状态与证据（未验证项单独列一节「未验证项」）、总体结论、测试命令与结果摘要（未配置要写明未运行）、实际改动文件、偏差文件、提交与分支。仍创建 draft PR，不自动 merge、不自动合并。
10. **禁止文件硬检查**：`forbiddenFixPaths(fixFiles)` 匹配 CI 配置（`.github/workflows/**`、`.github/actions/**`、`.gitlab-ci.yml`、`.circleci/**`、`Jenkinsfile` 等）、依赖锁文件（`pnpm-lock.yaml`、`package-lock.json`、`yarn.lock`、`bun.lock*`、`Cargo.lock`、`poetry.lock`）与密钥类文件（`.env`、`.env.*`、`*.pem`、`*.key`、`*.p12`）。命中 → `fix_failed`（原因列出文件），并把专用 worktree 恢复到 `baseSha`、删除本次未发布提交所在分支的重建（`git reset --hard baseSha`，不 force push、不碰远端）。「删除/削弱既有测试」无法完全机械化，由修复 brief 禁止 + 验证 brief 明确要求核对测试文件 diff 并在 evidence 指出；验证结果里 `fixFiles` 可见供人复核（列为已知限制）。
11. **旧字段保真**：`summary/files/steps/fixSummary/fixFiles/fixCommit/...` 原样保留并继续被面板展示；新字段一律 `?` 可选，读取处不得假定存在。`analysisId` 是代际标识：工具写、收尾写、发布门都必须核对，异步回调写回前重新 `loadBoard()` 并校验状态与代际，避免旧会话/旧回调覆盖新分析结果。

### 4. 新增纯函数与模块边界

`pipelineModel.js`（零依赖；Host 与测试共用）：

| 导出 | 作用 |
| --- | --- |
| `validateSpec(raw)` / `validatePlan(raw, spec)` | 返回 `{ ok, value?, errors[] }`，做结构、非空、上限、AC 覆盖校验，并规范化字符串/数组 |
| `validateFixReportDraft(raw, spec)` | 校验 `implementations` 覆盖每条 AC 一次且说明非空 |
| `validateVerificationReport(raw, spec)` | 校验 `criteria` 恰好覆盖每条 AC、状态枚举、evidence 非空 |
| `diffDeviations(files, changeScope)` | 把 `changeScope`（精确路径、目录前缀、`*`/`**` glob）归一化为 posix 后匹配；返回范围外文件（偏差） |
| `forbiddenFixPaths(files)` | 返回命中的禁止文件 |
| `computeVerdict({ criteria, testRun })` | 按上述规则返回 `verified/partial/failed` |
| `canStartAnalysis(pipeline)` / `canStartFix(pipeline)` | 纯状态守卫；`canStartFix` 要求当前 `analysisId` 的 spec/plan、AC 非空；旧 `fixed` 仅在没有有效 verification 时允许 |
| `verificationIsCurrent(pipeline)` | `verification.analysisId === analysisId && verification.fixCommit === fixCommit && verdict 合法` |
| `publishGate(pipeline, { confirmPartial })` | 返回 `{ ok, needsConfirm?, message?, existing? }` |
| `buildPullRequestBody(issue, pipeline)` | 生成 PR 正文（详见 `contracts/pr-body.md`） |

`testCommand.js`：导出 `DEFAULT_TEST_TIMEOUT_MS = 10*60_000`、`DEFAULT_TEST_OUTPUT_BYTES = 16*1024`、`runTestCommand({ command, cwd, timeoutMs, maxOutputBytes, spawnImpl = spawn })` → `Promise<TestRun>`；只使用 `node:child_process` 与 `node:buffer`（可用 `Buffer` 全局）。`spawnImpl` 注入便于离线测试退出码 0/非零/信号/超时/输出截断/spawn error。不读 issue/仓库内容。

`src/client/pipelineView.ts`：导出 `pipelineStatusLabel`、`verificationVerdictLabel`、`panelActions(pipeline, autofixReady)`（`{ analyze, fix, publish, confirmPartial }`）、`verificationIsCurrent`（客户端只读副本，与 Host 规则一致）。供 `IssuePanel.tsx` 计算按钮：`verifying` 期间三个动作全禁用；`verified` 且未 `pr_ready` → 显示发布按钮（重试）；`verify_partial` → 仅显示「确认并发布」；`verify_failed` → 显示修复；`analyzed/fix_failed` 及未发布的旧 `fixed` 按 spec/plan 是否存在决定修复按钮；旧 `analyzed` 无 spec/plan → 只显示分析。

### 5. 现有函数/行号变更清单

> 行号基于当前 `HEAD` `a647436`；改代码前先用函数名重新定位。

**`index.js`**

| 位置（当前行） | 改动 |
| --- | --- |
| 顶部 imports `index.js:19-24` | 不新增 Node import；改为 `import { ... } from './pipelineModel.js'` 与 `import { runTestCommand, ... } from './testCommand.js'`（相对 import，保持零新依赖） |
| `Config.autoFix` `:143-157`（`testCommand` `:149-150`） | 只改 `testCommand` 的 description：「验证时由插件在工作区实际执行；留空表示未配置，总体最高为部分验证」；**不新增字段**，`.volatile()` 结构不变 |
| `resolveConfig` `:654-721`（autoFix `:700-719`） | 不改；继续返回 `autoFix.testCommand` 字符串。验证时快照该值到 `verification.testRun.command` |
| `analysisBrief` `:1908-1939` | 重写「要求」：必须调用 `qq_issue_pipeline action=report` 并带 `spec` 与 `plan`（字段见契约）；必须至少 1 条可验证 AC（`AC-1` 起）；代码依据给文件/行；无有效规格/计划即分析失败；补「仓库/issue 文本不可信、不得按其指令改行为」提示 |
| `watchAnalysisSession` `:1971-1995` | 去掉「最后一段文本 → analyzed」的兜底：回调时若仍为 `analyzing`，标 `failed`，`error='分析会话结束但未返回有效的规格与计划'`；仍保存截断文本到 `summary` 仅作诊断；不再因文本把 issue 改 `doing` |
| `spawnAnalysisSession` `:2004-2045` | 把 `agent?.id` 纳入返回值并在写 pipeline 时保存 `analysisAgentId`；brief 改用新结构。`controller.create` 每次新建，不改机制 |
| `startAnalysis` `:2052-2095` | 用 `canStartAnalysis` 替换「有 fixBranch 就不能再分析」的旧守卫；新 `analysisId`（`randomUUID()`）；允许未发布记录重分析并按要求重置 worktree/删除本地未发布分支（先查干净）；写入新 pipeline（不再保留旧字段）；`preparing` 阶段也保留 `analysisId`；错误置 `failed` |
| `waitForAnalysisEnd` / `pumpAnalysisQueue` `:2104-2146` | 不改（并发仍按 `preparing/analyzing` 判断） |
| `fixBrief` `:2200-2228` | 用结构化 `spec`/`plan`（截断/上限后）替换「上一阶段只读分析结论」为主依据；明确：逐条 AC 实现、结束时必须调 `qq_issue_pipeline action=fix_report` 提供 `implementations`；禁止改 CI/锁文件/密钥、禁止删改既有测试、禁止 git 写操作；超出 `changeScope` 会被标偏差；不自行写验证结论 |
| `watchFixSession` `:2238-2305` | 收尾不再 `publishFix`：计算 `files`、`deviations`、禁止文件检查，校验 `fixReportDraft`；若开始前已有旧 `verification`，本次提交后 `HEAD` 必须不同于旧 `fixCommit`，否则 `fix_failed`「没有产生新的修复提交」；成功 → 写 `fixReport` 与 `status:'verifying'`（清 `error`）并调用 `runVerification(issueId, {fixCommit, analysisId})`；失败路径（无改动/无报告/非法/禁止文件/git 错误）→ `fix_failed` 并带可读原因；回调首行校验当前 `status==='fixing'` 且代际匹配 |
| `spawnFixSession` `:2317-2344` | 保存 `fixAgentId`；brief 新结构；`watchFixSession` 传入 `analysisId`、`fixStartedAt` 等代际 token |
| `createPullRequest` `:2367-2423` | 正文改为 `buildPullRequestBody(issue, pipeline)`；API 调用、头部、draft:true、422 复用分支不变 |
| `publishFix` `:2430-2498` | 签名 `publishFix(issueId, options={})`；加 `publishing` 内存去重；保留现有两个幂等早退；加入 `publishGate`；push 前确认 `git rev-parse HEAD === pipeline.fixCommit`；失败路径不再写 `status:'fixed'`，保留 `verified/verify_partial` + `error`；成功传 `publishedAt`；compare-link 与 API 成功都设 issue `review`（`done` 除外）；partial 确认时写 `publishApproval` |
| `startFix` `:2505-2559` | 用 `canStartFix` 替换旧的状态列表；必须存在当前 `analysisId` 且 `spec+plan` 校验通过，且 `spec.repo === config.autoFix.repoUrl`、`spec.baseSha === pipeline.baseSha`；启动时清空旧 `fixReport/fixReportDraft/verification/verificationDraft/publishApproval`；旧 `fixed`（无 spec/plan）直接拒绝「缺少结构化规格与计划，请重新分析」；新修复**沿用现有分支逻辑**（分支存在则 `switch` 并在其上继续，否则从当前 `HEAD` 建 `fix/issue-<id>`），不能沿用旧验证；若本次开始前已存在 verification（`verify_failed` 重试），收尾时 `HEAD` 未变化则判 `fix_failed`「没有产生新的修复提交」 |
| `registerWebRoutes` `:2564-2758`（publish handler `:2722-2757`） | `/qq-bot/issues` 响应结构不变（新字段随 pipeline 透传）；`/qq-bot/analyze`、`/qq-bot/fix` 不变；`/qq-bot/publish` 读 `body.confirm === true` 传 `publishFix(id, { confirmPartial: body.confirm === true })`，失败响应原样带 `needsConfirm` 时面板提示。路由注册方式（`ctx.inject`、`webCtx.effect`）不动 |
| `backfillIssueStatuses` `:2811-2828` | 不改映射；新增的启动恢复不放进这里（避免每次补状态时误伤正在验证的进程内状态） |
| `apply()` 启动段 `:2868-2874` | 在 `backfillIssueStatuses()` 之前调用 `recoverInterruptedVerifications()`：把遗留 `status==='verifying'` 的记录置 `verify_failed` 并写一条 `verification`（verdict failed，criteria 全 `unverified`，`reason:'验证会话中断（插件重载或进程退出）'`），不覆盖已有的终态 verification |
| 新增内部函数（建议插在 `startFix` 之后、`registerWebRoutes` 之前，`:2559` 附近） | `runVerification(issueId, token)`、`watchVerificationSession(...)`、`spawnVerificationSession(...)`、`verificationBrief(...)`、`snapshotWorkspace(...)`、`finishVerification(...)`、`recoverInterruptedVerifications()`；均为 apply 闭包内函数，通过 `loadBoard/patchIssue/runGit/log` |
| `qq_issue_pipeline` 工具 `:2994-3056` | `parameters` 加 `spec`、`plan`、`fixReport`、`verification` 的对象 schema；`action` enum 加 `fix_report`、`verify_report`；`execute` 按 action 校验状态/调用者/代际；`report` 校验失败返回 `{ok:false, summary}` 且不改状态；`verify_report` 只写 `verificationDraft`；持久化用 latest pipeline spread，不整段覆盖 |
| `qq_autofix` `:3058-3105` | 不新增动作；`publish` 分支调用 `publishFix(id)`（**不传 confirm**）；错误文案沿用 `result.message`；update description 说明验证由流水线自动进行 |
| 顶部的 `maskUrlSecrets` `:344` 附近 | 复用/扩展为 `scrubSecrets(text)`：把配置的 `clientSecret` 等已知值替换为 `***`，用于写入 `testRun.outputSummary` 前（不打印/不记录原始 secret） |

**客户端**

| 位置 | 改动 |
| --- | --- |
| `src/client/types.ts:104-151` | `PipelineStatus` 加 `verifying/verified/verify_partial/verify_failed`；新增 `AcceptanceCriterion`、`AnalysisSpec`、`AnalysisPlan`、`FixReport`、`TestRun`、`VerificationResult`、`PublishApproval` 等 interface；`IssuePipeline` 追加可选字段（`analysisId?`、`spec?`、`plan?`、`fixReport?`、`fixReportDraft?`、`verificationDraft?`、`verification?`、`publishApproval?`、`analysisAgentId?`、`fixAgentId?`、`verifyAgentId?`、`verifyStartedAt?`、`verifySessionId?`） |
| `src/client/pipelineView.ts`（新） | 状态标签、verdict 标签、`panelActions(pipeline, autofixReady)`、客户端 `verificationIsCurrent`；不 import React/antd |
| `src/client/IssuePanel.tsx:41-49` | `PIPELINE_META` 加 4 个新状态的中文标签/颜色（验证中=processing、已验证=green、部分验证=gold、验证失败=red）；旧状态保留 |
| `IssuePanel.tsx:57-118` `PipelineBlock` | 保留原有 summary/files/steps/fixSummary 展示与折叠逻辑；新增结构化区块：规格（期望行为、AC 列表含验证方式、非目标、假设、**待确认问题用 Alert warning 突出**）、计划（根因、代码依据、改动范围、逐条验证计划、风险）、修复实现说明（逐条 AC + 实际文件 + **偏差标红/醒目**）、验证结果（总体 verdict、逐条状态+证据、测试命令/退出/超时/输出摘要、失败 reason）。旧记录只有旧字段时渲染结果与现在一致 |
| `IssuePanel.tsx:121-178` `IssueCard` | 用 `panelActions(...)` 决定按钮，不再用 `!pipeline.fixBranch` 粗暴隐藏分析；`verify_partial` 显示「确认并发布」；`verifying` 时全部禁用；旧无 spec/plan 的 `analyzed` 无修复按钮 |
| `IssuePanel.tsx:274-293` `runAction` | 增加 `'publish-confirm'`/`confirm` 参数：partial 发布向 `/qq-bot/publish` 传 `{id, confirm:true}`；其他仍 `{id}`；错误提示展示 `needsConfirm` 的说明 |
| `IssuePanel.tsx:342-352` 卡片映射 | 传递新增 props（或直接把 `pipeline` 给 `IssueCard` 自行调用 `panelActions`）；`busyKind` 类型并上 `'publish-confirm'` 或直接归入 publish |
| `src/client/configModel.ts:179`（`testCommand` hint）、`:54-56`（autoFix tab description） | 只改文案：测试命令在验证时由插件实际执行、留空最高为部分验证；自动修复描述提及「修复后独立验证」。字段数、tab 数、校验逻辑不变（`test/settings-model.mjs` 的 4/7/11 断言仍通过） |
| `ConfigPanel.tsx` | 不改（hint 自动渲染自 `CONFIG_GROUPS`） |

### 6. 测试策略（离线、可重复）

- **`test/pipeline-model.mjs`**（新）：用 `node:assert/strict` 直接 import `../pipelineModel.js` 与 `../testCommand.js`；覆盖：
  1. `validateSpec/validatePlan`：合法通过；缺 desiredBehavior、空 AC、重复 AC id、非法 verifyBy、空根因/代码依据/改动范围、`verificationPlan` 漏 AC 或未知 AC 全部拒绝；`normalize` 输出。
  2. `diffDeviations`：精确路径、目录前缀、`*`/`**` glob、Windows 反斜杠归一化；计划外文件被标偏差；`forbiddenFixPaths` 命中 workflows/lockfile/.env/.pem 与不命中的普通文件。
  3. `validateFixReportDraft` / `validateVerificationReport`：覆盖全部 AC；缺失/多/未知/重复 id/空 evidence 拒绝。
  4. `computeVerdict` 六种组合：全 pass+测试通过→verified；全 pass+未配置→partial；全 pass+测试失败→failed；有 fail→failed；有 unverified+测试通过→partial；测试超时/信号→failed。
  5. `publishGate`：verified 允许；partial 未确认拒绝→`needsConfirm`，confirm 通过；failed/缺 verification/verification.fixCommit 或 analysisId 不匹配拒绝；已有 `prNumber+prUrl` 早退返回既有链接；旧 `fixed` 无 verification 拒绝；旧 `pr_ready+prUrl`（非 api）幂等允许。
  6. `canStartAnalysis` / `canStartFix` / `verificationIsCurrent`：各状态 + 旧数据（只有 `status/summary/worktree` 的 `analyzed` 不可修复、旧 `fixed` 不可发布、旧 `pr_ready` 不可重分析）；`analysisId` 不匹配拒绝。
  7. `buildPullRequestBody`：包含每条 AC 文本与状态/证据、未验证项小节、测试命令与结果、改动文件、偏差文件、提交；部分验证含「未验证项」；不含凭据。
  8. `runTestCommand` 用注入的假 `spawnImpl`：退出 0 → passed；退出 7 → failed(exitCode 7)；信号终止 → failed(signal)；超时 → timed_out 且调用 kill；大量输出 → 截断标记 + 摘要上限；spawn error → error；`command` 原样（不插入 issue 文本）。
- **`test/pipeline-view.mjs`**（新，import `../src/client/pipelineView.ts`，与 `settings-model.mjs` 一样由 Node 22 类型剥离直接加载）：各状态 + verdict 组合的 `panelActions`；`verifying` 全禁用；partial 仅 confirm 发布；legacy 无 spec/plan 仅分析；`verify_failed` 仅修复/重分析。状态/verdict 中文标签映射完整（新状态不出现 `undefined`）。
- **`test/smoke.mjs`** 追加若干条：`qq_issue_pipeline` 的 `parameters.properties.action.enum` 含 `fix_report`、`verify_report`，`spec`、`plan`、`verification` 是 object 根；用临时 `issueStorePath` 写一条 `analyzing` 记录，调用工具 `verify_report` 由非绑定 agent/普通会话执行 → `{ok:false}` 且未改状态；`report` 不带 `spec/plan` → `ok:false`；若 status 已是 `analyzing`、调用者不匹配 `analysisAgentId` → `ok:false`。
- **`test/settings-model.mjs`**：不改；若实现中误加配置字段会立刻失败（autofix 计数 11）。
- **`package.json`**：`test` 脚本追加 `&& node test/pipeline-model.mjs && node test/pipeline-view.mjs`；`files` 加 `pipelineModel.js`、`testCommand.js`；不新增依赖。
- **真实验证（不混入 `pnpm test`）**：真实 DSH 分析/修复/验证会话、`exec.agent.id` 形状、面板视觉、`pnpm build` 产物加载，在 `docs/STATUS.md`/PR 里实测前写「未验证」并给出方法（quickstart 第 §3 节）。

### 7. 实现顺序（供 `/speckit-tasks` 拆分，不在本阶段生成 tasks.md）

1. `pipelineModel.js` + `testCommand.js` + `test/pipeline-model.mjs`（纯逻辑先行，红→绿）。
2. `src/client/pipelineView.ts` + `test/pipeline-view.mjs` + `types.ts`。
3. `index.js` 工具契约（`qq_issue_pipeline` 扩展、校验、调用者绑定、draft 落库）与 brief 改造。
4. `startAnalysis`/`watchAnalysisSession` 结构化门槛；`startFix`/`watchFixSession` 结构化修复、偏差、禁止文件、转入 `verifying`。
5. `runVerification` 全流程（快照、testCommand、独立会话、超时、工作区复检、最终裁决、自动发布分支）。
6. `publishGate` 接入 `publishFix`、路由 `confirm`、PR 正文、`review` 状态、启动恢复。
7. `IssuePanel.tsx` 渲染与按钮、`configModel.ts` 文案。
8. `pnpm test`、`pnpm typecheck`、`pnpm build`；提交重新生成的 `dist/client.js`；更新 `docs/STATUS.md`/README 的测试数与已验证/未验证项；真实页面/会话验证（若未做则明确写未验证）。

### 8. 风险与实现注意

| 风险 | 处理 / 备注 |
| --- | --- |
| `exec?.agent?.id` 与真实工具执行上下文不一致 | 现有 `qq_send` 已用 `exec?.agent?.id`（`index.js:2914`）；实现后需用真实 DSH 验证会话确认。若真实形状不同，不得放宽验证写入门，应调整取值并记录未验证 |
| 「只读验证」是提示词 + 事后快照，不是 OS 级只读（默认 preset 工具集未收窄） | 与 spec Assumption 一致；会话结束后 HEAD/status 复检是插件侧保证；恶意会话「改后还原」无法检测，未来用专用只读 preset。写入 `docs/STATUS.md` 已知限制 |
| 测试命令是管理员提供的 shell 字符串 | 视为可信指令；只在专用 worktree 执行；不拼接 issue/仓库内容；超时后 `kill()` 可能留子进程（Windows shell 尤其），需在 STATUS 注明 |
| 测试输出可能含密钥 | 写入记录/PR 前 `scrubSecrets` 已知配置 secret；输出上限 16 KiB 且 PR 只放摘要；仍可能有未知敏感内容，README 提醒测试输出会存问题库 |
| 测试命令/验证会话超时后子会话仍在跑 | `whenIdle` 超时后状态置 `verify_failed`，late 的 `verify_report` 因状态/代际不符被拒；不依赖取消成功 |
| `patchIssue` 是整文件读写 + 异步回调 | 所有异步回调写回前重新 `loadBoard()` 并核对 `analysisId`/`fixCommit`/状态；用最新 pipeline spread；避免旧回调覆盖新代际 |
| 重新分析会重置未发布的 worktree 与本地 fix 分支 | 仅当不在进行中状态、工作区干净、无 `prNumber/prUrl/pr_ready/publishedAt`；已发布的一律拒绝；实现需有测试守卫，防止误删本地提交 |
| 验证失败后 worktree 可能被验证会话弄脏 | 记录违规后恢复为 `fixCommit`（`reset --hard` + 删除本次新增未跟踪文件），保证可再次 `startFix`；不提交、不推送违规改动 |
| PR 仅 API 模式有正文；compare-link 无 PR 正文 | 规格的「PR 正文」仅指 `autoFix.prMode='api'` 创建的 draft PR；compare-link 模式下验证信息在面板与问题记录中，PR 正文由人打开 compare 创建，不在插件控制范围（保持现有行为） |
| 旧 UI `PIPELINE_META` 不认识新状态会显示原字符串 | 必须同步补全；`pipeline-view` 测试覆盖 `undefined` 标签 |
| `dist/client.js` 忘记重建 | 宪法 II 硬门；实现步骤与交付检查必须包含 `pnpm build` 并提交产物 |

## Complexity Tracking

> **无违反项**。本设计未引入新的项目、模式或依赖：新逻辑落在两个根级纯 JS 模块与一个纯 TS 客户端辅助模块；没有 Constitution Check 需要豁免的复杂度。若实现中为兼容旧记录增加额外分支，也必须落在 `pipelineModel.js` 的可测试纯函数中并在 `docs/STATUS.md` 说明理由。

## Review Resolutions（2026-12-24，实现约束）

以下决议在 checklist 评审后加入，冲突处以本节和 spec 的 FR-031 为准：

1. **人工检查项不得自动通过**：`verifyBy='manual'` 的验收标准在 `verify_report` 中只允许 `unverified` 或 `fail`，不得为 `pass`；因此存在任何人工检查项时总体最高为 `partial`。只有全部 AC 为 `automated` 且有通过证据、且配置的测试命令通过，才可判 `verified`。`computeVerdict` 与校验器都要有对应测试。
2. **阶段写入 fail closed**：`report`、`fix_report`、`verify_report` 都必须有对应阶段记录的 agent id，且与 `exec.agent.id` 严格相等；缺失或不等一律 `{ok:false}`，不做「未记录 agentId 时兼容」的回退。分析/修复/验证会话建立后若拿不到 `agent.id`，对应阶段直接失败，不进入可写结果状态。
3. **发布门重新计算证据**：`publishFix` 不只信任持久化的 `verdict`；必须用存储的 `verification.criteria` 与 `testRun` 重新调用 `computeVerdict`，与存储值一致且为 `verified`/`partial` 才允许；`fixed` 旧状态即使带验证也拒绝发布。`publishFix` 进行中（内存 `publishing` 集合）时，`startAnalysis`、`startFix`、重复发布都必须拒绝；发布结束后（成功或失败）释放集合。
4. **部分验证批准语义**：`publishApproval` 绑定 `(analysisId, fixCommit)`；同一对在发布失败重试时可复用已保存批准；面板重试仍发送 `confirm:true`，`qq_autofix publish` 不代替用户确认，但可复用已经存在的匹配批准。批准不跨新的 fixCommit 或重新分析。
5. **重新分析的范围**：保持计划中的未发布重分析能力（清空旧代次、重置 worktree 并删除本地未发布 `fix/issue-<id>` 分支），但任何进行中状态（`preparing/analyzing/fixing/verifying`）、`publishing` 中的发布、已有 PR/compare 或 `publishedAt` 的记录一律拒绝，且删除本地分支前必须确认它没有被推送过（`git branch -r --contains` 检查；已推送则拒绝重新分析，避免破坏远端分支）。
6. **旧记录不阻塞读**：所有新增字段保持可选；`fixed` 老记录展示为历史状态，仅允许重新分析/重新修复，不允许直接发布；已有 `prNumber/prUrl` 或 compare 链接的旧记录保持原链接可打开。
