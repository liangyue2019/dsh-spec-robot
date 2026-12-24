# 研发流程：规格驱动开发（SDD）

本仓库使用 [GitHub Spec Kit](https://github.com/github/spec-kit) 1.5.1（DSH 集成）。原则与硬约束见
[.specify/memory/constitution.md](../.specify/memory/constitution.md)；本文只说明日常怎么用。

## 已安装的内容

- `.dsh/skills/speckit-*`：DSH 的 agent skills（由 Spec Kit 管理）。调用名是连字符形式，例如
  `/speckit-specify`，不是 `specify` 终端命令。技能只提供流程指令，实际读写仍由 DSH 会话完成。
- `.specify/`：宪法、模板、脚本与当前功能指针。脚本固定使用 **Python 变体**
  （`python .specify/scripts/python/<script>.py ...`）。本机对工作区里的 PowerShell 脚本有执行限制，
  直接运行 `.ps1` 会被判定为未签名并拒绝，因此不要切回 `--script ps`。
- `specs/`：每个功能一个目录（首次创建功能时生成），随代码一起提交。
- `specify` CLI 安装在 uv 工具目录（本机为 `%USERPROFILE%\.local\bin`），只用于初始化、升级与安装扩展。
  本机 `dsh` 命令不在 PATH 中，`specify check` 的 agent 探测可能报告 dsh not found；
  这不影响 `.dsh/skills/` 里的技能使用。

## 在哪个目录使用

- 在 **`qq-bot/`（本仓库根，也是最近的 `.git` 祖先）** 打开 DSH 会话。DSH 只在项目根扫描
  `.dsh/skills`，在 `pm-robot/` 根目录打开的会话看不到这些 `/speckit-*` 技能（根目录的
  `AGENTS.md` 只负责指路）。新会话仍看不到技能时，确认会话工作目录确实是 `qq-bot/`，必要时重开会话。
- 官方文档常把命令写成 `/speckit.specify`，DSH skills 模式下实际是 `/speckit-specify`。本文统一用连字符写法。

## 该走哪条流程

| 变更类型 | 流程 |
| --- | --- |
| 新功能、较大优化（多文件、用户可见行为、协议/配置/流水线变更） | 完整 SDD（下面的功能流程） |
| 需求有歧义 | 先 `/speckit-specify`，再用 `/speckit-clarify`；仍不清楚就先讨论，不要进入实现 |
| Bug，根因不清或影响面较大 | 先写简短问题规格（或安装 `bug` 扩展，按 assess → fix → test 走） |
| 局部小 Bug | 先补一个能失败的回归测试，再修复；照常过质量门 |
| 错别字、纯文档、不改变行为的单行配置 | 跳过规格，但仍做相关检查 |

## 功能流程（在 `qq-bot/` 仓库根）

按顺序推进，**每个阶段先审阅产物再继续**，不要让 AI 从一句话需求直接跳到代码。

| 步骤 | 技能 | 作用 | 产物 |
| --- | --- | --- | --- |
| 1 | `/speckit-specify "需求描述"` | 写清做什么、为什么、验收标准；不写技术栈 | `specs/NNN-slug/spec.md` |
| 2 | `/speckit-clarify`（可选） | 针对歧义最多问 5 个问题，把回答写回规格 | 更新 `spec.md` |
| 3 | `/speckit-plan` | 出技术方案；参数里给技术栈与约束，并核对宪法检查门 | `specs/NNN-slug/plan.md` 等 |
| 4 | `/speckit-checklist`（可选） | 生成需求质量清单（“给需求写单元测试”） | `specs/NNN-slug/checklists/*.md`，由人评审勾选 |
| 5 | `/speckit-tasks` | 按阶段和依赖顺序拆任务 | `specs/NNN-slug/tasks.md` |
| 6 | `/speckit-analyze`（可选） | 只读检查 spec / plan / tasks 是否一致，报告冲突与遗漏 | 分析报告，不改文件 |
| 7 | `/speckit-implement` | 按任务实现、补测试；可用参数只做某几个阶段 | 代码、测试 |
| 8 | `/speckit-converge` | 核对实现与三份产物，只追加不改删代码 | 报告；有缺口时向 `tasks.md` 追加 Convergence 任务 |

若 converge 追加了任务，再跑 `/speckit-implement` 和 `/speckit-converge`，直到报告收敛。
checklist 由评审者拥有，agent 可以在实现前读取未勾选项并询问，但不会、也不得替你勾选。

## Bug 流程

- 可选扩展：`specify extension add bug`。安装后按同一 `slug` 依次运行
  `/speckit-bug-assess "症状" slug=<name>` → `/speckit-bug-fix slug=<name>` → `/speckit-bug-test slug=<name>`，
  产物在 `.specify/bugs/<slug>/`；分析只读，只有 fix 改源码。
- 不安装扩展也可以：为复杂 Bug 写一份简短规格（期望行为、验收标准、非目标），再修复；
  局部 Bug 直接测试先行。无论哪条路径都要过质量门并在 PR 写明验证。

## 质量门与提交前清单

1. `pnpm test`：离线运行 `test/smoke.mjs` 与 `test/settings-model.mjs`。
2. `pnpm typecheck`。
3. `pnpm build`：修改过 `src/` 时必须重新构建并提交 `dist/client.js`；**禁止手改 `dist/`**。
4. 真实环境或页面相关的验证：实际跑过才写“已验证”，否则在 `docs/STATUS.md` 或 PR 中列为“未验证”，写明原因与后续验证方式。
5. 同步更新 README / `docs/STATUS.md` 中受影响的测试数量、行为说明、已验证/未验证结论。
6. 确认没有凭据、token 或隐私数据进入提交、日志或文档。
7. 提交信息用 `type(scope): summary`；复杂变更用独立分支与 PR，并按 `.github/PULL_REQUEST_TEMPLATE.md` 填写。

## 文档分工

| 文件 | 负责什么 |
| --- | --- |
| `.specify/memory/constitution.md` | 长期原则与硬约束（每次 plan 的 Constitution Check 依据） |
| `specs/NNN-slug/` | 单个功能的需求、方案、任务与验收标准（决策记录，随代码提交） |
| `docs/STATUS.md` | 当前接手状态：实现进度、已验证/未验证、已知限制、下一步 |
| `README.md` | 面向使用者的安装、配置、功能与排错说明 |
| `docs/AUTO-FIX-DESIGN.md` | 自动修复流水线的历史可行性/设计记录，只作背景，不是当前规格 |
| `docs/SDD-WORKFLOW.md` | 本文件：日常研发流程 |

`docs/STATUS.md` 与 README 不再承载需求本身；需要细节时链接到对应的 `specs/` 目录。
修改宪法须通过 PR 并递增版本号：删除或重新定义原则为 MAJOR，新增原则/章节为 MINOR，
措辞修订为 PATCH。
