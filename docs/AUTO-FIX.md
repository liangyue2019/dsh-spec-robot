# 自动修复流水线

自动修复功能把问题面板中的一条问题，按“**分析 → 修复 → 独立验证 → 发布**”推进到修复分支或 draft PR。修复在目标仓库的专用 worktree 中进行，默认不接触用户工作区。

## 前提

- `autoFix.enabled: true` 且配置了 `autoFix.repoUrl`。
- 配置目标仓库的 `baseBranch`、`deployRef`（以及 `tag-pattern` 时的 `tagPattern`）。
- 建议配置 `autoFix.testCommand`，例如 `node --test`、`pnpm test`；不配置时验证最高只能得到“部分验证”。
- `prMode: api` 需要 GitHub 凭据（`GITHUB_TOKEN`/`GH_TOKEN`、`.env` 或 Git Credential Manager）；`prMode: compare-link` 只需要可推送的 git 凭据。
- 字段默认值和完整配置说明见 [CONFIGURATION.md](CONFIGURATION.md)。

## 用户流程

1. **登记问题**：在 QQ 群 @ 机器人，问题会进入问题面板；也可以在测试或开发时直接向问题库写入一条问题记录并调用 `qq_autofix`。
2. **分析**：`autoAnalyze` 为 `all` 时新问题会自动分析；也可以点击面板上的「分析」。分析只读，产出：
   - 规格：期望行为、验收标准（每条标记 `automated` 或 `manual`）、非目标、假设、待确认问题；
   - 计划：根因、代码依据、计划改动范围、逐条验证计划、风险。
   - 分析失败或缺少可验收的规格/计划时，问题标为 `failed`，修复入口不可用。
3. **审阅并修复**：在面板查看规格、计划和待确认问题，确认后点击「修复」。点击即表示接受已记录假设继续；修复会话按规格和计划改动代码/测试，结束时提交逐条实现说明。插件用 git 计算实际改动文件与计划外偏差，并拒绝修改 CI 配置、依赖锁文件、密钥类文件的修复。
4. **独立验证**：修复提交后插件先在 worktree 执行 `testCommand`（若配置），再新建一个只读验证会话逐条核对验收标准。验证结论由插件计算，不采信修复或验证会话自行声明的总体结果。
5. **发布**：按验证结果处理：

| 结论 | 条件 | 行为 |
| --- | --- | --- |
| `verified`（已验证） | 全部验收标准为自动检查且通过、无人工检查项/未验证项、`testCommand` 通过 | 自动发布 |
| `partial`（部分验证） | 存在人工检查项或未验证项，或未配置测试命令 | 不自动发布；面板显示「确认并发布」，点击后才发布 |
| `failed`（验证失败） | 测试命令失败/超时、任一验收标准失败、验证报告缺失或非法、会话失败/超时、验证会话修改工作区等 | 不发布；问题保持未发布状态，可重新修复 |

发布是指**把修复分支 `fix/issue-N` 推到远端，并按 `prMode` 生成结果**：

- `api`：调用 GitHub REST API 创建 **draft PR**（同分支已有 open PR 时复用）；
- `compare-link`：只推送分支并生成 GitHub compare 链接，PR 由人工创建；
- 任何模式都**不会推送到 main、不会 force push、不会自动合并**。发布成功后问题状态进入 `review`；发布失败保留验证结果和错误信息，可重试。

## 状态与数据

面板中的流水线状态包括：分析/修复进行中、`analyzed`、`fixing`、`verifying`、`verified`、`verify_partial`、`verify_failed`、`fix_failed`、`pr_ready`。旧版本记录没有结构化规格/验证字段时仍可显示，但旧的 `analyzed` 需要重新分析后才能修复，旧 `fixed` 不能直接发布。

进度、规格、计划、修复说明、偏差文件、验证逐条结果、测试命令输出摘要和 PR 链接都保存在问题库 `$DSH_HOME/pm-bot/issues.json` 中；每个问题的 worktree 位于 `$DSH_HOME/pm-bot/autofix/worktrees/`。

## 发布后的内容

`api` 模式生成的 PR 正文包含：问题、分析摘要、规格与验收标准、逐条验证状态与证据、未验证项（部分验证时）、测试命令与结果摘要、实际改动文件与偏差。PR 标题和正文会对已知凭据（`clientSecret`、环境变量/`.env` 的 GitHub token、本次解析的 token）做脱敏。

## 安全与已知限制

- 分析会话只读；修复只允许在专用 worktree 内改动；验证会话只读。这里的「只读」通过提示词和会话结束后的 HEAD/状态快照共同约束，**不是 OS 级沙箱**；验证会话改动后还原无法被事后快照发现。
- `testCommand` 是管理员配置的 shell 命令，只在目标 worktree 中执行，并有超时和输出上限；命令本身由管理员信任。超时后进程清理在 Windows 上可能残留子进程。
- `testCommand` 输出会保存摘要（截断 16 KiB 并擦除已知 secret）；未知敏感内容仍可能被测到。仅由 Git Credential Manager 解析的 GitHub token 不会从预发布测试输出中擦除，但会在 PR 正文/标题中显式擦除。
- 验证会话的报告缺失、非法、超时或修改工作区都会导致验证失败；插件重载后遗留的验证中记录会在下次启动时标为验证失败，且不会自动清理遗留的脏 worktree。
- `compare-link` 模式没有插件生成的 PR 正文；`autoFix.prMode: gh` 当前未实现，等同 `compare-link`。
- 其他实现限制、已知问题和验证状态见 [STATUS.md](STATUS.md) 与 [../specs/001-pipeline-spec-verify/](../specs/001-pipeline-spec-verify/)。
