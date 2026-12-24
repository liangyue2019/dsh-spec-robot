# Quickstart: 目标仓库 Spec Kit 文档兼容 — 验证指南

**Feature**: 002-sdd-doc-sync | **Date**: 2026-12-24 | **Plan**: [plan.md](./plan.md) | 契约: [contracts/sdd-contract.md](./contracts/sdd-contract.md) | 数据: [data-model.md](./data-model.md)

本文件只做验证/运行指南；实现与测试任务见后续 `tasks.md`。真实环境步骤不纳入 `pnpm test`，实测前一律写「未验证」。

## 0. 前置条件

- 在 `D:\PycharmProjects\pm-robot\qq-bot`（仓库根）操作；分支 `002-sdd-doc-sync`。
- Node 22 + pnpm（依赖已安装）；离线测试不需要网络、真实 QQ/LLM/GitHub。
- 目标仓库测试样例来自 `D:\PycharmProjects\dsh-board\agent-usage-statistics`：已有 `.specify/{memory,templates,scripts}` 与 `specs/001-usage-dashboard/{spec,plan,tasks}.md`、`specs/002-tool-failure-insights/{spec,plan,tasks}.md`。离线测试用临时 git 仓库自建同构 fixture，不依赖该目录。
- 真实环境验证需要目标仓库的测试 tag 已包含 `.specify/` 与基线 feature 文档（PR 分支/推送已完成）；若目标仓库当前测试 tag（如 `v0.1.1`）不含，先按目标仓库流程补 tag/提交。

## 1. 离线质量门（每次实现交付必跑）

```powershell
cd D:\PycharmProjects\pm-robot\qq-bot
pnpm test          # 4 个脚本：pipeline-model / pipeline-view / settings-model / smoke
pnpm typecheck     # 无错误
pnpm build         # 重新生成 dist/client.js，构建守卫通过
git status --short # 改了 src/ 时 dist/client.js 必须有对应变化
```

- 测试数量/通过数以实际输出为准，并同步 `docs/STATUS.md`、`docs/DEVELOPMENT.md`（及 README 中受影响数字）；`test/settings-model.mjs` 的设置字段计数从 4/7/11 改为 **4/7/12**。
- 可实现后单独跑脚本：`node test/pipeline-model.mjs`、`node test/pipeline-view.mjs`、`node test/settings-model.mjs`、`node test/smoke.mjs`。

## 2. 离线场景（实现后由测试脚本覆盖）

> 对应计划 [Test Strategy](./plan.md#test-strategy)；集成测试使用临时本地 git 仓库 + 假 `sessionController`/`whenIdle` + 假 `fetch`（现有 `test/smoke.mjs` 的 `createRepoFixture`/`createPipelineHarness` 扩展）。每组都断言目标仓库文件状态（`git status --porcelain`、`HEAD`、具体文件内容）。

### 2.1 检测与设置（auto/off/on）

- `autoFix.sddMode=auto` + fixture 有 `.specify/` → 分析后 `pipeline.sdd.enabled=true`、`hasSpecify=true`、`mode='auto'`；分析 prompt 含 `.specify/memory/constitution.md`、`specs/001-existing` 与 `brief` 格式要求。
- `auto` + 无 `.specify/` → `enabled=false`；prompt 不要求 SDD；修复不写任何 `specs/` 文档，行为同 001（SDD 文件改动会失败，见 2.5）。
- `off` + 有 `.specify/` → `enabled=false`；prompt 不提 SDD；report 带非空 `featurePaths` 被拒；修复保持 001。
- `on` + 无 `.specify/` → `enabled=true`，`hasSpecify=false`；允许提议新 `specs/<NNN>-<slug>`，**不会创建 `.specify/`**；`specs/` 不存在也可 create。
- 设置：`configModel.ts` 的 autofix tab 含 `autoFix.sddMode` select（auto/off/on 三选项）；`settings-model` 计数 4/7/12；Host 非法值回退 `auto`。

### 2.2 brief 与路径校验（report）

- 新 report 缺 `brief` → `ok:false`，pipeline 仍 `analyzing`，不写 spec/plan/brief；SDD 关闭也一样要求 `brief`（`featurePaths: []`）。
- SDD 开 + `featurePaths` 空/≤2 位编号/大写/下划线/`../`/绝对路径/反斜杠/重复/未知 action → report 拒绝，原因可读。
- SDD 开 + `modify` 目标 `specs/001-existing`（基准有 spec.md）→ 成功写 `pipeline.brief`（`analysisId`、`recordedAt`、normalized 字段），同时保留 `summary/files/steps`。
- `modify` 指向缺少 `spec.md` 的目录 → 拒绝；`create` 指向基准已存在的 `specs/001-existing` → 拒绝；`create` 指向 `specs/003-new-feature`（基准不存在）→ 接受。
- SDD 关 + 非空 `featurePaths`/candidates → 拒绝。
- 旧 001 记录无 brief 仍可读旧字段（面板/JSON），但不能修复（见 2.6）。
- `candidates` 仅展示：不等于授权；`startFix` 仅用 `featurePaths`。

### 2.3 分析只读证明

- 分析中假会话写 `src/app.js` 或 `specs/001-existing/spec.md`（或新建文件）后调用 report → `ok:false`、pipeline `failed`、`error` 指出变更/未跟踪路径；worktree 恢复 `baseSha`、`git status --porcelain` 空；`.specify/` 与 `specs/` 内容不变（可用 `git diff <baseSha>`/`git rev-parse HEAD` 核对）。
- 分析正常 report（不写文件）→ `analyzed` 且 `analysisWorkspaceCheck.clean=true`；`git rev-parse HEAD` 仍等于 `baseSha`、`git status --porcelain` 空（分析前后无任何文件变化）。
- `.specify/**`、`specs/**`、代码文件同样适用；分析 prompt 明示只读且不运行 `.specify/scripts`。

### 2.4 修复门禁与点击语义

- 同一分析 `analyzed` 后：`POST /qq-bot/fix {id}` 成功创建修复会话（假 controller 计数 +1），prompt 含宪法/模板/目标现有文档、规则（先文档后代码、tasks 只追加、受保护路径）和本次 spec/plan。
- 篡改/制造无效状态：无 brief（旧记录）、brief 与 analysisId 不符、`sdd.analysisId/baseSha` 不符、SDD 开但 featurePaths 为空/非法、SDD 关但非空 → `startFix` 返回 `ok:false`（HTTP 400），不新建会话/分支/提交，不写 `.specify/`、`specs/`、代码。
- 修复请求体只 `{id}`；不接受路径覆盖（构造带额外字段请求仍按存储 brief 执行或忽略）。
- 分析后修改 `autoFix.sddMode`（如 auto→off）不改变该已分析记录的快照行为；重新分析后按新设置。

### 2.5 修复收尾：成功与受保护路径

成功（modify）：分析 brief 指向 `specs/001-existing`；假修复会话更新 `spec.md`（或追加「规格未变」）、`plan.md`、追加 `tasks.md` 并改 `src/app.js`；提交 `fix_report` 后 idle →
- `status` 经 `verifying` 最终 `verified`/`verify_partial`（按测试命令与 AC）；
- `pipeline.sddChanges.features = [{path:'specs/001-existing', action:'modify', files:[...], created:[...]}]`；`fixCommit` 的 `git show --name-only` 同时含三个文档与代码文件（同一分支/提交）；
- `fixFiles` 含文档与代码；`deviations` 不含 SDD 文档；`fixReport.files` 含全部。

成功（create）：brief `specs/003-new-feature (create)`；修复写三个新文档 + 代码 → 成功；`action='create'`、`created` 含三文档；其他 feature 与 `.specify/` 未改。

缺 plan/tasks 的已有 feature：fixture 的 `specs/001-existing` 只有 `spec.md`；修复创建 `plan.md`/`tasks.md` 并保留 spec 历史 → 成功，`created` 含两个新文件。

失败表（每项独立 fixture，修改后提交并 idle；断言 `fix_failed`、不进入 `verifying`/不新增验证会话、worktree 回到 `baseSha` 且 clean、`fixCommit` 为空、`sddChanges` 无、`sddViolations` 有、`error` 含原因）：

| 场景 | 期望 rule/原因 |
| --- | --- |
| 改 `.specify/memory/constitution.md` 或 `.specify/templates/*` 或 `.specify/scripts/*` | `protected-path` |
| 改 `specs/002-other/spec.md`（其他 feature） | `outside-feature` |
| 改目标 `checklists/requirements.md` 或新建 checklist 文件 | `checklist` |
| 目标下新增非 `.md` 文件 / `specs/` 根文件 | `outside-feature` |
| 删除既有 `specs/001-existing/spec.md`（或重命名） | `deleted-doc` |
| `tasks.md` 重写/改字/删行（非追加） | `tasks-not-append` |
| 删掉既有 spec/plan 的章节标题，或清空文档 | `history-removed` |
| 缺必需 `tasks.md`/`plan.md`/`spec.md` | `missing-required` |
| SDD 关闭下写 `specs/` 或 `.specify/` 文件 | `sdd-disabled-write` |
| 001 forbidden（CI/锁文件/密钥）仍失败 | 现有 forbidden 文案 |

### 2.6 重试、代次与旧记录

- **重试**：新 feature create → 首次修复写三文档 + 代码但不调用 `fix_report` → `fix_failed`（保留 fixCommit/提交在分支）。再次点击修复：`sddFix` 授权使 create 目录已存在不被误拒；第二会话继续改文档并补 `fix_report` → `verifying` 成功。另：首次因受保护路径被 `reset --hard baseSha` 后重试可重新创建文档。断言第二轮清掉旧 `sddChanges/sddViolations`，`sddChanges.fixCommit` 为新 `fixCommit`。
- **代次**：重新分析 → 旧 `brief/sdd/sddFix/sddChanges` 被整条替换清除；旧 report（旧 analysisId/旧 agent）被拒；旧 `sddChanges` 不出现在面板/PR；`baseSha` 与 `sdd.baseSha` 不一致 → `startFix` 拒绝。
- **旧记录**：手工写入 001 风格 `analyzed`（有 spec/plan/summary，无 brief/sdd）→ 面板旧字段可读、`panelActions.fix=false`；`startFix` 拒绝并提示重新分析；`pr_ready` 旧记录（有 prUrl / PR）发布幂等早退仍成功；旧 `fixed` 仍不能发布。

### 2.7 验证、发布与 PR 正文

- 验证 prompt 含 SDD 目标/文档列表与只读提示；验证会话尝试写 `specs/001-existing/spec.md` → 现有快照复检 `verify_failed` 且恢复至 `fixCommit`（001 规则）。
- `publishGate` 单测：`sdd.enabled` + 删/改 `sddChanges`（或 fixCommit 不符）→ 拒绝，即使 verification 看似通过；匹配时 verified 通过；旧记录（无 sdd）不受影响；`pr_ready` 幂等早退仍通过。
- `prMode:'api'` + 假 fetch 捕获 PR body（`githubRepo/insteadOf` 现有机制）→ 含 `## SDD 文档变更`、feature 路径、修改/新建、文档文件列表；PR 仍 `draft:true`、不推 main/不合并。
- 无 SDD/关闭/旧记录 → 正文**没有** SDD 小节；`compare-link` 模式行为不变；脱敏仍覆盖新字段（可用含 token 的测试文本验证）。

### 2.8 客户端纯逻辑

- `test/pipeline-view.mjs`：`briefIsCurrent` 代次/形状/空路径（enabled/disabled）各例；`panelActions` 有 brief 的 `analyzed/fix_failed/verify_failed` → fix=true，旧 analyzed 无 brief → fix=false（analyze 仍 true），`verify_partial` 确认发布不变；`briefFeatures` 标签映射（修改/新建）；`sddChangesForDisplay` 仅当前 fixCommit。
- `test/settings-model.mjs`：计数 4/7/12、`autoFix.sddMode` 属于 autofix、select 三选项（如断言）。
- `test/pipeline-model.mjs`：`validateBrief`、路径分类/历史/必需文档助手、`publishGate`、`buildPullRequestBody` 的 SDD 新用例（见 plan Test Strategy §1）。

## 3. 真实环境手工验证（不纳入 `pnpm test`；实测前标「未验证」）

前提：本地 profile（desktop）插件为仓库链接、`autoFix.enabled=true`、`repoUrl` 指向目标仓库、`testCommand` 已配置、`prMode=api`（或按需要）、目标仓库测试 tag 已含 `.specify/` 与 feature 文档；用一个**未发布**的测试 issue（不要复用已有 PR 的 #7，除非仅验证只读展示）。

1. **准备**：在目标仓库刷新测试 tag/推送（`.specify/`、`specs/001-usage-dashboard`、`specs/002-tool-failure-insights` 可达）；记录基准 `baseSha`。插件设置页「自动修复」tab 应看到「SDD 模式」=自动检测（默认）。
2. **分析**：在面板点该 issue「分析」。预期：简述区显示分析结果、方向、feature 路径（修改/新建标签）；「分析详情」可展开看到 spec/plan/证据/步骤。结束后在目标仓库 worktree 执行 `git status --porcelain` 应为空、`git rev-parse HEAD` == 基准 `baseSha`，`.specify/`、`specs/` 无变化。
3. **确认与修复**：审阅简述（路径/动作与预期一致）后点「修复」。预期：修复会话按目标先更新/创建 `spec.md`、`plan.md`、`tasks.md`（tasks 仅追加）再改代码；插件提交一个 fix commit（代码 + 文档同提交）；进入独立验证。若不合法路径/越权文件，修复应 `fix_failed` 并显示可读原因，不能进入验证。
4. **验证与发布**：验证通过后（`verified` 自动或 `verify_partial` 确认）按既有流程生成 draft PR；用 `gh pr view <N> --json body` 或 GitHub API 检查正文含「SDD 文档变更」路径/动作/文件。确认 PR 仍为 draft、未推 main、未合并。
5. **边界抽查**：`sddMode=off` 时同一仓库分析/修复不显示/不写 SDD 文档；`sddMode=on` 在无 `.specify/` 的测试仓库只写 `specs/`，不创建 `.specify/`；旧 001 记录（无 brief）仍可读但修复按钮不可用，重新分析后可修复。
6. **记录**：真实 DSH 会话是否输出 brief/按规则改文档、面板视觉与点击、Windows 上真实 git 行为等未实测项在 `docs/STATUS.md`/PR 中写「未验证」及后续方法；测试计数以实际输出更新。

### 3.1 常见问题

- 分析后仍显示旧摘要/无 feature 路径：确认记录是 001 旧数据（需重新分析）还是 report 未带 brief（看 `pipeline.error`）；本功能不迁移旧记录。
- `auto` 模式没识别到 `.specify/`：确认分析用的 `baseSha`/tag 真的包含 `.specify/`（`git ls-tree <ref> .specify`）；否则用 `sddMode=on`（不会创建 `.specify/`）或更新 tag。
- 修复提示 create 目标已存在：说明该分析未持有有效 `sddFix` 授权（重新分析）或基准已有同名 feature（应改为 modify 并重新分析）。
- `fix_failed` 后 worktree 有残留：插件只在 SDD/forbidden 违规路径做 `reset --hard baseSha`；其它失败（如缺 `fix_report`）按 001 保留分支提交供重试。人工清理前先查看 `pipeline.error`/`sddViolations` 与 worktree 状态。
