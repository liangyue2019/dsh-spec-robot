# Quickstart / 验证指南：问题卡牌分析区优化

**Feature**: 003-card-analysis-layout | **Plan**: [plan.md](./plan.md) | **Contracts**: [contracts/003-contract.md](./contracts/003-contract.md)

本功能没有新的配置或路由；所有契约细节见 [data-model.md](./data-model.md) 与 [contracts/003-contract.md](./contracts/003-contract.md)。以下只列运行/验证步骤与预期。

## 0. 前置

- 在 `qq-bot/` 仓库根（`D:\PycharmProjects\pm-robot\qq-bot`），分支 `003-card-analysis-layout`（基线 `a18d155`，叠在 `002-sdd-doc-sync` 上）。
- Node 22（`node -v`）、pnpm 已安装：`pnpm install`（lockfile 不应因本功能改变；不得新增依赖）。
- 离线测试全程不访问真实 QQ / LLM / GitHub / 公网。
- 手工验证需要正在运行的 DSH Web GUI 与已加载的 `qq-bot` 插件；**改 `src/client` 后必须先 `pnpm build` 再刷新页面**。

## 1. 离线自动化验证（实现后执行）

```powershell
pnpm test
pnpm typecheck
pnpm build
git status --short
```

预期：

| 命令 | 预期 |
| --- | --- |
| `pnpm test` | 四个脚本全部通过（smoke / settings-model / pipeline-model / pipeline-view）。数量以实际输出为准；实现后同步 `docs/STATUS.md`、`docs/DEVELOPMENT.md` 的计数，不得照抄旧值 154/154。 |
| `pnpm typecheck` | 无错误（含 `SpecChanges.tsx`、`types.ts` 新字段、`useId`/Drawer props）。 |
| `pnpm build` | 通过 `build.mjs` 两道守卫，重新生成 `dist/client.js`；不出现 `process.env` 残留/未声明 external 报错；记录新体积（基线约 597 KiB）。 |
| `git status --short` | 只应有本功能相关文件；`dist/client.js` 必须是由 build 重新生成的变更；不得有临时测试数据。 |

### 1.1 测试覆盖点（与验收对应）

- `test/pipeline-model.mjs`：
  - `validateBrief` 新形状：`summary` 300 个 ASCII 字通过 / 301 拒绝；300 个 emoji 通过 / 301 拒绝（按 code point，不是 UTF-16）；空/仅空白/旧 `analysis+direction`-only 被拒；错误含「简述最多 300 字」；featurePaths/candidates/SDD 规则保持。
  - 新 `validateStoredBrief`：新 v2 通过；旧 002 `analysis+direction` 通过（`legacy:true`）；旧字段缺失/超长被拒；不修改入参。
  - 既有 `publishGate`、SDD changes 分类/历史、`buildPullRequestBody` 断言不动（PR 正文输出不变）。
- `test/pipeline-view.mjs`：
  - `briefSummary` 的 trim、300/301、emoji 裁剪（299+`…`，总 ≤300 code point）、旧字段 `；` 拼接、旧 001 空、stale 空；
  - `briefIsCurrent` 接受新 v2 与旧 v1；旧 001 无 brief false；
  - `briefFeatures` 新形状（无 analysis/direction）；
  - `specChangesForDisplay` 五类 fixture：无数据 / 仅 planned / 仅 actual / both / candidates；SDD 关闭全空；只有 candidates → `hasChanges:false`、无入口；同 path 计划+实际并存不合并，count 去重且不含候选；stale 过滤；
  - 源码契约断言：默认 `useState(false)`、`aria-expanded={detailsOpen}`、`aria-controls`、按钮文案、SpecChangesBlock 在详情末尾且在 Drawer 中、`sddViolations`/fix/verification/fixSummary 在折叠外、`Spec 改动` 受 `hasChanges` 保护、`SpecChanges.tsx` 无 fetch/路由字符串。
- `test/smoke.mjs`：
  - `runAnalysis`/`sddBrief`/所有直接 report 迁移到 `brief.summary`；写入 `schemaVersion:2` 且无 `analysis`/`direction`；顶层 `summary` 仍是长摘要；
  - 旧形状-only report 被拒且状态仍 `analyzing`；300 通过/301 emoji 等边界（与 model 层双保险）不写半成品；
  - **旧 002 记录**（v1 brief，合法 sdd）调用 fix 成功进入修复；旧记录字段原样；**旧 001 无 brief** fix 仍拒绝；
  - prompt 含 summary/≤300/code point 语义、区分顶层 summary；schema `brief.required` 为 `['summary','featurePaths']` 且无 analysis/direction；
  - 现有 SDD 门禁/只读证明/发布门/PR 正文/验证只读测试全绿。
- `test/settings-model.mjs`：不改；字段计数 **4 / 7 / 12** 与 `autoFix.sddMode` 断言保持。

失败排查方向：300/301 断言失败先查 `Array.from` vs `.length`；旧 002 修复失败查 `startFix` 是否仍调 `validateBrief` 而非 `validateStoredBrief`；schema 失败查 `brief.required` 是否仍含 analysis/direction。

## 2. 手动核对（无真实会话也能做：用隔离的本地问题库副本）

> 仅操作测试用的问题库/临时 issue，不提交运行数据；不要把 `.env`、token、真实 QQ 内容贴进文档/提交。改 `issueStorePath` 改回原值或恢复原 profile。

1. 备份当前 `$DSH_HOME/pm-bot/issues.json`（或把配置 `issueStorePath` 指向一份副本），确保可回滚。
2. 用副本实际验证以下记录（可从 data-model 的持久化片段构造；字段要带合法 `analysisId/baseSha/worktree/sdd/spec/plan` 才会被面板当作可操作记录）：
   - 新 v2 brief（planned：`featurePaths` 非空、无 `sddChanges`）；
   - 新 v2 brief + 当前 `sddChanges`（actual）；
   - planned + actual 都有、且其中同 path 重复；candidates 非空；
   - 只有 candidates（无 planned/actual）；
   - SDD `enabled:false`；
   - 旧 002 v1 brief（`analysis`+`direction`，无 `summary`；修复入口应仍可用）；
   - 旧 001 无 `brief`（保持旧摘要/规格/计划）；
   - 一条 `sddViolations` 非空的失败记录。
3. 刷新 DSH 页面，逐项核对 §3 的期望。

也可用真实流程替代种子：完成一次真实分析得到新 `brief.summary`（需 LLM/真实仓库）；在验证过真实环境后再把相应结论写入 STATUS。

## 3. 真实页面验证清单（必须人工执行后才可写「已验证」）

把每条的结果/日期/环境记录到 `docs/STATUS.md`（实现者未执行前保持「未验证」）：

### A. 简述 / 详情/ 可访问状态

- [ ] 新 v2 卡首次出现：只看到「简述：…」（≤300 字，内部换行按 pre-wrap 显示）与操作按钮；**没有** feature 路径、候选、长摘要、spec、plan 在简述区。
- [ ] 分析详情默认不显示内容；按钮初始 `aria-expanded="false"`（浏览器 DevTools/Accessibility 检查）；点击后 `aria-expanded="true"`、按钮变「收起分析详情」，依次显示：长分析、相关文件、步骤、规格、计划，**末尾**「Spec 文档改动」；空字段不出现标题。再次点击收起回 `false`，内容消失。
- [ ] `fixSummary`、修复实现说明、验证结果仍在详情折叠区之外；`sddViolations` 红色告警在详情收起时也可见。
- [ ] 点击展开/收起不发起网络请求、不改变问题/流水线状态（DevTools Network + 刷新前后 `issues.json`）。

### B. Spec 改动按钮 / Drawer

- [ ] 无 `brief.featurePaths`、无当前 `sddChanges`、SDD 关闭：无「Spec 改动」按钮，详情展开后无 Spec 区块。
- [ ] 仅 planned（分析完未修复）：按钮出现（数量为 planned 去重 path 数）；打开后按修改/新建列出 path，并显示「计划改动，点击修复后才会写入」。
- [ ] 仅 actual 或 planned+actual：打开后 actual 显示每个 feature Tag + path + 文档文件（spec/plan/tasks 等）；同 path 在计划与实际两节各自呈现不合并，数量按去重 path 计。
- [ ] candidates：视图中「候选（未确定，非授权目标）」列出；不计入按钮数量、不混入 planned/actual；**只有候选时按钮不存在**。
- [ ] 点击按钮只打开只读 Drawer：右侧/宽度同 SettingsDrawer 风格；有右上自绘关闭按钮与底部「关闭」；Esc/遮罩关闭有效；Drawer 内无提交/保存/修复按钮；打开/关闭无 POST、无状态变化；不改变详情展开状态。
- [ ] 详情内末尾区块与 Drawer 内容一致（同源）。
- [ ] 15 秒轮询后已展开的详情/Drawer 保持打开（筛选切换导致卸载可回到默认）；刷新后新代次卡不显示旧 brief/旧 sddChanges。

### C. 旧记录与门禁

- [ ] 旧 002 v1 记录：显示由 `analysis`/`direction` 拼接的简述（`legacy`，超过 300 code point 时只显示 299+`…`、总 ≤300；记录字段不被改写）；修复按钮仍出现，点击修复仍能进入修复会话（Host 接受旧 brief）；修复后的 sddChanges 等流程正常。
- [ ] 旧 001 无 brief：保持旧摘要（>140 字可展开）、规格/计划展示；不出现「简述」「展开分析详情」「Spec 改动」；修复入口不可用（需重新分析）。
- [ ] 新 report 用旧 `{analysis,direction}` 形状：工具返回可读拒绝（含「简述最多 300 字」类信息/旧格式不再接受），问题仍 `analyzing`，无 brief 半成品；用 300 字合法 summary 重报成功，`issues.json` 的 `brief` 有 `schemaVersion:2`/`summary`，无 `analysis`/`direction`，顶层 `summary` 仍是长分析。
- [ ] 发布的 PR（api 模式）正文与 002 预期一致（无新增简述小节；SDD 文档变更、脱敏逻辑不变）；`publishGate` 对 sddChanges 的检查不变。

### D. 构建与文档

- [ ] 刷新页面加载的是新 `dist/client.js`；页面无控制台错误（Drawer/useId 等）。
- [ ] README/AUTO-FIX/CONFIGURATION/DEVELOPMENT/STATUS 的事实与新行为一致；测试数量、构建体积为实跑值；真实环境未跑的项仍标「未验证」。

## 4. 收尾

- 把实际 `pnpm test` 各脚本数量、`pnpm typecheck` 结果、`pnpm build` 体积/守卫结果、手工验证清单结果写入 `docs/STATUS.md`；未验证项保留「未验证」与原因。
- 确认 `git diff` 无 `.env`/凭据/运行数据；确认 002 的 spec/plan 与 003 的 spec/checklists 未被改写；提交时带上 `dist/client.js` 与规格产物（由 lead 决定提交/PR）。

## 后续修订（2026-12-25，用户反馈 #7）

旧 001 记录 #7 没有 `brief`，原先的 quickstart 期望其保持旧布局；请以修订后的 `spec.md`、`plan.md` 与 `tasks.md` T036–T041 为准：旧 001 也显示兼容简述与默认折叠的分析详情；`fixSummary`/`fixReport`/`verification` 在独立默认折叠的「修复与验证详情」区；验证 #7 时确认只显示短简述和两个折叠入口，展开后分别查看，refresh/15 秒轮询不改变状态。真实页面验证仍为人工未验证项。
