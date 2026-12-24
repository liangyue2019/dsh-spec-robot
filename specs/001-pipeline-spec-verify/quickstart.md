# Quickstart: 修复流水线结构化规格与独立验证 — 验证指南

**Feature**: `001-pipeline-spec-verify` | **Plan**: [plan.md](./plan.md) | **Data model**: [data-model.md](./data-model.md) | **Contracts**: [pipeline-tool](./contracts/pipeline-tool.md)、[http-routes](./contracts/http-routes.md)、[pr-body](./contracts/pr-body.md)

> 本文件是**验证/运行指南**，不重复实现细节。实现后（`/speckit-tasks` → `/speckit-implement`）按下面的场景逐项验证。自动化部分必须离线、可重复；真实环境部分只有实际跑过才能写「已验证」，否则写「未验证」并注明原因与后续方法。

## 0. 前置条件

- 仓库根：`D:\PycharmProjects\pm-robot\qq-bot`（`<repo>`），分支 `001-pipeline-spec-verify`。
- Node 22（当前 22.23.1）；已 `pnpm install`。
- 无需真实 QQ、LLM、GitHub token 或公网（自动化部分不访问网络）。
- 本功能实现后应存在：`pipelineModel.js`、`testCommand.js`、`src/client/pipelineView.ts`、`test/pipeline-model.mjs`、`test/pipeline-view.mjs`（若实现时命名有变，以 `package.json#scripts.test` 为准）。

## 1. 离线质量门（每次交付必跑）

```powershell
cd D:\PycharmProjects\pm-robot\qq-bot
pnpm test
pnpm typecheck
pnpm build
```

预期：
- `pnpm test`：`test/smoke.mjs`、`test/settings-model.mjs`、`test/pipeline-model.mjs`、`test/pipeline-view.mjs` 全部 PASS，退出码 0。`settings-model.mjs` 的 autofix 字段数仍为 11（没有新配置字段）。
- `pnpm typecheck`：无错误。
- `pnpm build`：输出 `wrote dist/client.js (...)`；构建守卫未触发（无 `process.env`、无未声明 external）。`git status` 应显示 `dist/client.js` 已被重新生成（若改动过 `src/client`）。
- 不新增运行时依赖：`git diff package.json` 的 `dependencies`/`devDependencies` 无变化；只应有 `files`/`scripts.test` 变更（按 plan）。

## 2. 离线场景（由测试脚本覆盖，可按文件运行）

| # | 场景（对应 spec） | 自动化入口 | 预期 |
| --- | --- | --- | --- |
| A1 | 合法 `spec`+`plan` 通过校验（FR-001/002/003） | `node test/pipeline-model.mjs`：`validateSpec`/`validatePlan` 合法用例 | 通过，返回规范化 `value` |
| A2 | 空 AC、重复 AC id、非法 verifyBy、空根因/证据/改动范围、漏 AC 的 verificationPlan 被拒（US1-3、FR-001/002/003/008） | 同上非法用例 | `ok:false`，`errors` 含可读字段名 |
| A3 | 分析 `report` 缺 `spec`/`plan` 被拒且状态仍 `analyzing`/最终 `failed`（US1-3、FR-008） | `node test/smoke.mjs` 新增用例 | 工具返回 `{ok:false}`；后续 `whenIdle` 兜底为 `failed`（集成 harness） |
| A4 | 分析会话最后只剩自由文本 → 不得 `analyzed` | smoke/集成 harness（若实现暴露装配）或纯状态守卫测试 | `failed`，error 可读 |
| A5 | 偏差文件：计划外文件被标 `deviations`（US2-2、FR-011） | `pipeline-model`：`diffDeviations` | 计划外路径在返回数组，计划内/glob 内不在 |
| A6 | 禁止文件：`*.yml` workflow / lockfile / `.env`/`.pem`（FR-012） | `pipeline-model`：`forbiddenFixPaths` | 命中返回路径；普通源文件不命中 |
| A7 | 修复报告缺 AC / 重复 id 被拒（FR-011） | `pipeline-model`：`validateFixReportDraft` | `ok:false`；`watchFixSession` 对应 `fix_failed` |
| A8 | 无代码改动 → `fix_failed` 不验证不发布（US2-5、FR-014） | 纯逻辑/集成 harness 的 finish 分支测试（若封装为可测函数） | 状态 `fix_failed`，error 含「没有产生代码改动」 |
| A9 | 总体结论三态：全 pass+测试通过 → `verified`；全 pass+未配置 → `partial`；全 pass+测试失败 → `failed`；有 fail → `failed`；有 unverified → `partial`（US3-3/4/5、FR-018/019/020） | `pipeline-model`：`computeVerdict` 组合用例 | 六种组合返回值与上表一致 |
| A10 | 验证会话缺报告/非法/空 evidence/缺 AC → `failed`，不得 `verified`/`partial`（US3-6、FR-021） | `pipeline-model`：`validateVerificationReport`；集成 harness 的 `finishVerification` 分支 | 非法被判 `failed`；有可读 reason |
| A11 | 测试命令退出 0 / 非零 / 信号 / 超时 / spawn error / 未配置 → `TestRun.status` 对应，超时触发 kill（FR-017/020） | `pipeline-model`：`runTestCommand` 注入假 `spawnImpl` | `passed/failed/failed/timed_out/error/not_configured`；摘要 ≤16 KiB 且超限标记截断 |
| A12 | 发布门：verified 放行；partial 无确认拒绝（`needsConfirm`），`confirm:true` 或匹配 `publishApproval` 放行；failed/缺失/`fixCommit` 或 `analysisId` 不匹配拒绝（US3-3/4/5、FR-023/024、SC-002） | `pipeline-model`：`publishGate` 用例 | 与契约表一致 |
| A13 | 幂等：已有 `prNumber && prUrl` 或 `pr_ready && prUrl`（非 api）→ 返回既有链接，不重复建 PR；不因无新验证误拒（US1-5、Edge 多条） | `pipeline-model`：`publishGate` + `publishFix` 早退相关用例（若早退在 index.js，则由 smoke 覆盖） | 返回 `ok:true` 既有链接 |
| A14 | 旧数据兼容：`analyzed` 无 spec/plan 不给修复；旧 `fixed` 无 verification 不给发布；旧 `pr_ready` 不可重分析；读取不抛错（US1-4、US3-10、FR-024、SC-005） | `pipeline-model` `canStartAnalysis/canStartFix/publishGate` + `pipeline-view` 按钮 | 旧记录状态/按钮符合兼容矩阵；无异常 |
| A15 | 面板按钮：`verifying` 全禁用；`verify_partial` 仅「确认并发布」；`verify_failed` 仅修复/重分析；旧 `analyzed` 无 spec/plan 仅分析（FR-007、US3-1/4/5） | `node test/pipeline-view.mjs` | `panelActions` 各状态断言通过；状态/verdict 标签完整 |
| A16 | PR 正文：包含每条 AC 文本+状态+证据、未验证项、测试命令摘要、实际改动文件、偏差文件、提交（US3-7、FR-025、SC-003） | `pipeline-model`：`buildPullRequestBody`；partial 用例检查「未验证项」节包含每个 unverified AC id | 断言字符串包含；旧记录缺字段时仍返回非空、无 `undefined` |
| A17 | 代次：旧 `analysisId` 的 verification 不满足 `verificationIsCurrent`；`startFix` 清空旧 verification/approval；重新分析清空全部旧字段（FR-004、US3-9） | `pipeline-model`：`verificationIsCurrent`/`canStartFix`；集成 harness 调 `startAnalysis` 后检查 pipeline | 旧结果失效 |
| A18 | 重复触发：`verifying` 中再次 startVerification/startFix/publish 被拒或返回进行中，只一个会话（FR-022、SC-004） | 集成 harness（假 sessionController 计数 create 次数）+ `publish` 内存 guard 测试（若封装） | create 只调用一次；`publish` 不重复建 PR |
| A19 | 越权：普通/分析/修复会话调 `verify_report` 被拒且不改状态；`verifyAgentId` 缺失也拒（FR-028） | `test/smoke.mjs` 新增 + `pipeline-model` 若有可测的权限函数 | `{ok:false}`；`pipeline` 未变 |
| A20 | 丢失环境/启动恢复：遗留 `verifying` 在启动后变 `verify_failed` + reason（FR-021/029） | 实现需暴露可测的恢复函数或通过 smoke 预置 issues 文件后 apply 触发 | 状态 `verify_failed`，reason 含「中断」，无 pending 定时器 |
| A21 | 超时：验证会话 20 分钟（测试用短超时/注入时钟）→ `verify_failed` + `timedOut`，不卡在 `verifying`（FR-021/029） | 集成 harness 注入可配置超时或 fake timers | 状态终态，reason 含超时 |
| A22 | 工作区被验证会话修改：`HEAD` 或 `status` 变 → `verify_failed`，不提交不推送；之后 worktree 恢复可重试（FR-016） | 集成 harness（假 git 或临时目录）+ 纯快照比较函数 | 判失败，记录 violations |
| A23 | 重新分析：未发布时允许并清空旧 spec/plan/fix/verification；已发布（prUrl/prNumber）拒绝；工作区脏拒绝（US3-9、FR-004、Edge） | `pipeline-model` 守卫 + 集成 harness（临时 git worktree，可选） | 行为符合状态表 |

若某些集成 harness 没有在 `pnpm test` 中建有独立文件，也必须在 `test/pipeline-model.mjs` 或 `smoke.mjs` 中有对应断言；**不得**只靠手工验证覆盖 SC-006。

## 3. 真实环境手工验证（不纳入 `pnpm test`；实测前写「未验证」）

> 这些步骤依赖真实 DSH 会话、真实模型、可能真实推送 GitHub。请在**测试仓库/测试 profile** 上进行，不要对生产问题执行。任何一步未实际执行，`docs/STATUS.md` 与 PR 中必须写「未验证」及原因。

### 3.1 构建产物与旧数据展示

1. `pnpm build` 后刷新 DSH 页面（或按 `docs/STATUS.md` 的「重载插件」步骤重载 profile），打开问题面板。
2. 预先准备含旧记录（`analyzed` 无 spec/plan、`fixed` 无 verification、`pr_ready` 有 prUrl）的 `issues.json`，断言面板不报错、旧摘要/文件/步骤仍可展开查看、旧 PR 链接仍可点。
3. 断言新状态标签（验证中/已验证/部分验证/验证失败）不显示 `undefined`；待确认问题用醒目样式。

### 3.2 真实分析 → 修复 → 验证

1. 在 `autoFix.enabled=true`、`repoUrl` 指向测试仓库、`testCommand` 配成可运行的测试命令（如 `pnpm test`）的 profile 里，对测试问题点击「分析」。
2. 分析完成后面板应直接看到：期望行为、≥1 条 AC（含验证方式）、非目标、假设、待确认问题、根因、代码依据、改动范围、验证计划、风险；旧 summary/files/steps 仍可查看。检查 `issues.json` 的 `pipeline.spec/plan`。
3. 点击「修复」（用户点击即视为接受待确认问题中的假设）。修复完成后观察：`fixReport.implementations` 覆盖每条 AC；`fixFiles` 与 `git diff` 一致；计划外文件出现在 `deviations`；状态先短暂 `verifying`。
4. 验证结束后核对：
   - `verification.criteria` 每条 AC 状态/证据；
   - `verification.testRun` 记录了实际命令、退出码、耗时、输出摘要；未配置时写「未运行测试命令」；
   - 全部通过且测试通过 → `verified` → 自动 push + compare 链接/draft PR；PR 正文含契约要求的段落；
   - 未配置测试命令（临时清空）→ `verify_partial`，面板出现「确认并发布」，未确认前远端无新分支/PR；确认后成功发布且 issue 状态 → `review`；
   - 把 `testCommand` 改成必然失败的命令（如 `exit 1`）→ `verify_failed`，远端无分支/PR，面板有失败原因与逐条状态。
5. 验证失败后再次点击「修复」，确认会生成新的 `fixCommit`、旧 `verification` 不再使用、再次验证；验证运行中再次点修复/发布/验证应被拒或显示进行中。

### 3.3 会话身份与只读边界（当前最大未验证点）

- 用真实 DSH 会话确认工具 `execute(args, exec)` 的 `exec.agent.id` 与 `resolveAgent().agent.id` 一致；`verify_report` 由非验证会话调用应返回 `{ok:false, summary:'当前会话无权写入验证结论'}`。
- 观察验证会话结束后 `git -C <worktree> status --porcelain` 与 `git rev-parse HEAD` 未变；人为在验证会话里改一个文件，确认收尾判 `verify_failed` 并恢复 worktree。
- 若真实 DSH 行为与假设不符（例如 `exec.agent.id` 取不到），记录到 `docs/STATUS.md`/PR，**不得**放宽验证写入权限门；按真实形状调整并重新测试。

### 3.4 记录结果

在 `docs/STATUS.md`「验证状态」与 PR 中写清楚：
- 实际跑过的命令与结果（如 `pnpm test`: N/N 通过；`pnpm typecheck`；`pnpm build` 产物体积）；
- 真实会话/面板场景：哪些实际验证过，哪些「未验证 + 原因 + 后续方法」；
- 已知限制（只读靠提示词+快照、测试输出可能含敏感内容、超时子进程清理、compare-link 无 PR 正文等）。
