# Contract: 草稿 PR 正文（`buildPullRequestBody`）

**Feature**: `001-pipeline-spec-verify` | 代码位置：`pipelineModel.js` 的纯函数 `buildPullRequestBody(issue, pipeline)`；在 `index.js` 的 `createPullRequest`（当前 `index.js:2367-2423`，原内联正文 `:2374-2389`）中替换为调用它。

## 1. 何时生成

- 只有 `autoFix.prMode === 'api'` 创建 GitHub draft PR 时才生成并发送正文（现有 `createPullRequest` 路径）。
- `compare-link` 模式只推送分支并给比对链接，没有 PR 正文（现状不变；验证信息在问题记录与面板中）。`gh` 模式现有代码未单独实现（沿用 `prMode === 'api'` 分支 / compare-link），不在本功能扩张。
- 正文是**纯函数输出**，由解决的问题记录生成；不额外请求 GitHub。已存在的 PR 不被改写（保留幂等：已有 `prNumber && prUrl` 直接返回，422 already exists 复用现有 PR）。

## 2. 必备内容（测试断言点）

按顺序（空值段落可省略，但第 2–6 节在对应数据存在时必须出现）：

1. **头部**：`由自动修复流水线生成（问题 #<id>）。`
2. **问题**：`issue.summary || issue.title`；`issue.sourceText` 存在时截断 600 字符（沿用现有行为）。
3. **分析摘要**：`pipeline.summary` 截断 1500（沿用）。
4. **规格（期望行为与验收标准）**（新增）：
   - `pipeline.spec.desiredBehavior`（截断至 2000）；
   - 每条 AC 一行：`- [x] AC-1 文本（自动测试|人工检查）— 通过|失败|未验证：evidence`
     - 勾选符号只反映验证状态（`pass` → `[x]`，`fail`/`unverified` → `[ ]`）；**不得**把 `unverified` 写成通过；
     - 每条都必须出现，顺序与 `spec.acceptanceCriteria` 一致；`verification.criteria` 用 ac id 对应；
     - evidence 截断（≤500 字符/条）。
5. **验证结论与测试命令摘要**（新增）：
   - 一行总体结论：`已验证` / `部分验证` / `验证失败`（`verification.verdict` 映射）；
   - `测试命令：\`<command>\`` + 结果（`退出码 0，通过` / `退出码 N，失败` / `超时` / `被信号 <signal> 终止` / `未运行测试命令` / 未配置）；
   - `输出摘要：` 截断的 `testRun.outputSummary`（如为空写「（无输出）」）；
   - 未配置：明确写「未配置测试命令（未运行测试命令）」；
   - `verification.reason` 非空（失败时）写入「失败原因：…」。
6. **未验证项（如有）**（新增）：单独一节 `## 未验证项`，列出所有 `criteria.status === 'unverified'` 的 AC（`- AC-2 文本 — evidence`）。partial 必须有此节；没有未验证项时写「无」（或省略）——**SC-003 要求 partial 的 PR 明确列出所有未验证项**，测试用 `verdict==='partial'` 时断言每个未验证 AC 的 id 与文本都在正文里。
7. **修复说明**（沿用旧行为）：`pipeline.fixSummary`（截断 2000）；若 `fixReport.implementations` 存在，可附逐条实现说明（每条 acId + 简短实现，≤300；非必须，但建议包含以保持可追溯）。
8. **实际改动文件与偏差**（扩展旧行）：
   - `改动文件：` `pipeline.fixFiles`（或 `fixReport.files`）以 `、` 连接，空则「（见 diff）」；这些必须是插件用 git 算出的真实文件，不是模型自报；
   - `偏差文件：` `fixReport.deviations` 非空时列出（每个文件），无则「无」；偏差必须显眼（测试断言 partial/偏差场景正文含该文件名）；
9. **提交与分支**：`提交：<pipeline.fixCommit ?? ''>` + `分支：<pipeline.fixBranch ?? ''>`；若长度允许可加 `基准：<baseSha>`。
10. **不得出现**：凭据（token/secret）、完整未截断的测试输出、原始 `verificationDraft`、源 issue 里可能含有的 `clientSecret` 等。对 `summary/fixSummary/spec/plan/fixReport` 等来自模型的文本统一按上限截断后拼接。

## 3. 旧记录兼容

- `pipeline.spec`/`verification`/`fixReport` 缺失时（旧记录，`publishGate` 其实会拒绝发布，但纯函数仍需可调用、不抛错）：跳过第 4–6 节，保留原有 1–3、7–9 的内容，并加一行 `验证：无验证记录（升级前遗留）`。`buildPullRequestBody(issue, {})` 不得抛异常（纯函数测试覆盖）。
- `pipeline.summary`/`fixSummary`/`fixFiles` 旧字段的显示语义与现有正文一致。

## 4. 失败/边界

- `issue` 只有标题/摘要时也返回非空字符串；不得因 `null`/`undefined` 拼出 `undefined`。
- 标题沿用现有：`{fix|feat}(#<id>): <issue.title>`，截断 120；`draft: true` 不变。
- 正文长度：各段按上述上限截断；AC 上限 30 条 × ~1.5 KB，总长仍在 GitHub 限制内（实现可按 60k 字符硬截断并保留头部）。

## 5. 与规格的对应

- FR-025：验收标准及验证状态、测试命令结果摘要、未验证项（如有）、实际改动文件与偏差文件都在 PR 正文。
- SC-003：每条进入验证的 AC 可在 PR 中追溯到最终状态与证据；partial 的未验证项被逐条列出（测试检查）。
- FR-026：PR 仍是 draft，不自动合并（`createPullRequest` 的 `draft: true` 不变）；审查后状态由既有 `syncPrStates` 维护。
