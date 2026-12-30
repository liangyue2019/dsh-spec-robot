# 自动修复流水线

自动修复功能把问题面板中的一条问题，按“**分析 → 修复 → 独立验证 → 发布**”推进到修复分支或 draft PR。修复在目标仓库的专用 worktree 中进行，默认不接触用户工作区。

## 前提

- 打开「设置 → 自动修复」总开关，在「项目管理」为项目配置 `repoUrl` 或 `localPath`。未归档项目无需打开项目修复开关即可手动只读分析；人工分配不自动分析。
- 配置目标仓库的 `baseBranch`、`deployRef`（以及 `tag-pattern` 时的 `tagPattern`）。
- 建议配置 `autoFix.testCommand`，例如 `node --test`、`pnpm test`；不配置时验证最高只能得到“部分验证”。
- `prMode: api` 需要 GitHub 凭据（`GITHUB_TOKEN`/`GH_TOKEN`、`.env` 或 Git Credential Manager）；`prMode: compare-link` 只需要可推送的 git 凭据。
- 字段默认值和完整配置说明见 [CONFIGURATION.md](CONFIGURATION.md)。

每轮分析把项目策略固定到问题流水线。编辑仓库、部署基准、命令、超时或发布方式不会改动已有轮次，重新分析后采用新值。手动修复前请核对卡片上的本轮仓库和发布目标。仓库缓存和 worktree 按问题库、项目和仓库来源隔离。仅本地来源的轮次不推送，以下发布步骤只适用于已配置发布地址的轮次。归档或暂停总开关阻止启动新任务。项目修复开关关闭时只允许手动分析，不自动分析、修复、验证或发布。

## 单项目分析的归属复核

对于智能单派且存在多个允许候选的分析，模型在原报告内给出 correction，候选来自当前机器人、原会话及群规则。只选原项目则继续单仓；确认需要协作时，理由须引用本轮代码依据的文件路径，每项分工有效且置信度至少为 0.85。报告后等待分析会话退出及工作区只读复检，再复核候选与代次。成功后卡片保留原分析会话和理由，原编号转为多任务；手动触发才会衔接联合分析。未确定协作方、报告不完整、范围变化时请核对配置后重新分析。补入项目没有可用代码来源时，先补齐配置再手动联合分析。不会自动确认修复或发布。

## 联合流程

多项目首次处理在问题级启动。必须启用插件工具并具备宿主原生子 Agent、工具限制及工作区能力。分析与验证协调会话共享本轮多目录工作区；修复协调会话在专用空目录运行，不向子任务传递多目录写权限。子任务只能使用受限文件工具和阶段报告工具。插件执行管理员测试命令及 Git 操作。

新多项目问题只能走联合入口。分析可以在项目修复开关关闭时进行；确认时所有项目都须允许修复。补充说明和方案答复会发送给模型，不得填写凭据。确认绑定当前轮次，旧轮或重复操作会拒绝。执行顺序中同批并行、跨批按序；失败不启动后继批次。已有独立流水线的旧问题不被强制重置。

所有项目完整验证且跨项目验收通过后，依次发布核准的提交，不自动合并。多仓推送不是原子操作；某仓失败后保留已推送结果，重试跳过已成功的仓库。仅本地项目不推送。重载中断不会自动续跑，请先检查各工作区和未推送的提交。重新分析可能覆盖未推送改动和旧方案，操作前自行保留需要的结果。

### 联合环境测试

在一个参与项目填写「联合测试命令」，例如 `node "D:\Testing\check-worktrees.cjs"`（示例路径，需自备可信脚本）。建议脚本置于受管理员控制的环境目录，不能由修复会话修改。每轮联调只执行一次，采用该项目的超时和修复工作树作为工作目录。命令和回执均不要携带凭据。零个或多个命令只能部分验证；配置、环境说明或修复版本变化后请重新分析。

1. 读取环境变量 `DSH_JOINT_MANIFEST` 指向的临时 JSON 文件。顶层含 `runId`、一次性 `nonce`、`projects` 数组。成员含 `projectId`、`analysisId`、`commit`、`worktree`（修复工作树绝对路径）、`environment`（本地环境目录，可能尚不存在）。
2. 用每个 `worktree` 构建或启动隔离实例并核实实际版本。不要仅回抄清单、测试 `project` 主副本或借用用户的旧服务。使用隔离端口、数据和必要的本人授权，实际断言跨仓业务行为。脚本负责清理自启服务、恢复测试数据，内部超时应早于插件超时；外层超时不能保证终止所有孙进程。工作树须保持干净。
3. 成功才将 UTF-8 JSON 写到 `DSH_JOINT_RESULT` 指定路径并退出 0。回执为普通文件，至多 64 KiB，含原 `runId`、`nonce`、`passed:true`、`evidence`（跨项目操作、期望及实测）、`projects`（每个项目恰好一次，含原 `projectId`、`analysisId`、实测 `commit`、`passed:true`、`evidence`）。每条证据为 1–2000 字符的非空文本，写测试标识和结论，不写敏感数据或原始日志。失败请非零退出，缺失回执不能通过。
4. 插件前后核对版本和工作区并检查回执，不代替脚本保证断言质量。联调失败中止后续验证。联调成功时，已配置单仓命令的仍须执行并通过，未配置的用该项目联调证据。独立验证仍逐项核对，人工项不能自动判通过。发布及重试复核同轮全员凭据。

## 用户流程

1. **登记问题**：在 QQ 群 @ 机器人，问题会进入问题面板；也可以在隔离测试库中准备一条问题记录并调用 `spec_robot_autofix`。
2. **分析**：`autoAnalyze` 为 `all` 时新问题会自动分析；也可以点击面板上的「分析」。分析只读，产出：
   - 规格：期望行为、验收标准（每条标记 `automated` 或 `manual`）、非目标、假设、待确认问题；
   - 计划：根因、代码依据、计划改动范围、逐条验证计划、风险。
   - 分析简述（`brief.summary`，每次新分析必填，trim 后 1–300 个 Unicode code point，按 code point 计）：bug 写根因/疑似根因或影响，优化写优化方向/目标；不复制验收标准、文件清单或长实现步骤。与 `featurePaths`（每项含 `path` 和 `modify` / `create`）一起提交。长度超限直接拒绝、不静默截断；较长的分析摘要仍在顶层 `summary`，进入默认折叠的「分析详情」。
   - 分析失败或缺少可验收的规格/计划/分析简述时，问题标为 `failed`，修复入口不可用。分析结束时插件会复检 worktree `HEAD` 与工作区快照；有改动或未跟踪文件则拒绝报告、标 `failed` 并由插件恢复该专用 worktree。
3. **审阅并修复**：无论是否有待决问题，面板中的「确认方案」只打开审阅弹窗。先看业务目标、效果、实施、实际项目分工、假设、待决事项、验收和风险，再按需展开技术及执行环境。推荐不代替用户选择。
   - 结构化报告 `review` 的题目按序对应原问题。确认提交 `reviewVersion`、`decisions` 及可选附注 `clarification`，Host 按原题顺序计算答案，保存到 `reviewAnswers` 和 `answer`，合计限 1000 UTF-16 单元。单项绑定 `analysisId` 和 `confirmAssumptions:true`，联合绑定 `runId` 和 `confirm:true`。工具不能代确认。旧记录缺少结构化字段时保留原有字段和确认语义。
   - 补充并重新分析向 `/dsh-spec-robot/analyze` 提交 `{id,analysisId,clarification}`。补充去首尾空白后为 1–1000 UTF-16 单元，保存到本轮 `pipeline.clarification`，作为不可信背景传给分析会话。不会修改原反馈，不自动修复；重分析会替换旧流水线，后续普通重分析不继承补充。
   - 修复会话按规格和计划改动代码/测试，结束时提交逐条实现说明。插件用 git 计算实际改动文件与计划外偏差，并拒绝修改 CI 配置、依赖锁文件、密钥类文件的修复。
4. **独立验证**：修复提交后插件先在 worktree 执行 `testCommand`（若配置），再新建一个只读验证会话逐条核对验收标准。验证结论由插件计算，不采信修复或验证会话自行声明的总体结果。
5. **发布**：单项目按下表处理，多项目还须满足上述联合门槛：

| 结论 | 条件 | 行为 |
| --- | --- | --- |
| `verified`（已验证） | 全部验收标准为自动检查且通过、无人工检查项/未验证项、`testCommand` 通过 | 自动发布 |
| `partial`（部分验证） | 存在人工检查项或未验证项，或未配置测试命令 | 不自动发布；面板显示「确认并发布」，点击后才发布 |
| `failed`（验证失败） | 测试命令失败/超时、任一验收标准失败、验证报告缺失或非法、会话失败/超时、验证会话修改工作区等 | 不发布；问题保持未发布状态，可重新修复 |

多项目问题使用同一编号。`spec_robot_issues` 的 `list` 列出各任务项目 ID，`update` 须带目标 `projectId`。`spec_robot_autofix` 首次联合分析指定 `projectId=joint`，只对已有独立进度的历史任务指定具体项目 ID。报告按阶段和绑定会话定位。

发布是指**把修复分支 `fix/issue-N`（多任务为 `fix/issue-N-项目ID`）推到远端，并按 `prMode` 生成结果**：

- `api`：调用 GitHub REST API 创建 **draft PR**（同分支已有 open PR 时复用）；
- `compare-link`：只推送分支并生成 GitHub compare 链接，PR 由人工创建；
- 任何模式都**不会推送到 main、不会 force push、不会自动合并**。发布成功后问题状态进入 `review`；发布失败保留验证结果和错误信息，可重试。

## 状态与数据

面板中的流水线状态包括：分析/修复进行中、`analyzed`、`fixing`、`verifying`、`verified`、`verify_partial`、`verify_failed`、`fix_failed`、`pr_ready`。旧版本记录没有结构化规格/验证字段时仍可显示，但旧的 `analyzed` 需要重新分析后才能修复，旧 `fixed` 不能直接发布。

进度、规格、计划、修复说明、偏差文件、验证逐条结果、测试命令输出摘要和 PR 链接都保存在问题库（默认 `$DSH_HOME/dsh-spec-robot/issues.json`）中；每个问题的 worktree 位于 `$DSH_HOME/dsh-spec-robot/autofix/worktrees/`。

## 目标仓库 Spec Kit SDD 文档兼容（002）

- **模式与快照**：`autoFix.sddMode`（`auto` / `off` / `on`，默认 `auto`）。`auto` 只看分析基准的 worktree 是否存在 `.specify/` 目录；`off` 不读、不写、不要求 `.specify/`/`specs/`；`on` 强制启用但仍按实际文件读写，**不会创建 `.specify/`**（`.specify/`、`specs/` 不存在时可在 `on` 下提议新建 feature 路径）。模式在每次分析启动时快照到该分析的 SDD 上下文，调整设置只影响之后开始的；已有分析需要重新分析。
- **分析只读与简述**：SDD 启用时分析 prompt 要求只读查看 `.specify/memory/constitution.md`、`.specify/templates/` 与相关 feature 的 `spec.md`/`plan.md`/`tasks.md`，给出确定的 `modify` / `create` 路径；无法唯一确定时应 `action=fail` 并列出候选，不能编造路径；不执行目标仓库的 `.specify/scripts/**`。`report` 校验简述形态，并用基准树复核路径（`modify` 需已有 `spec.md`；`create` 在基准中不得存在）。分析只读证明有两道：`report` 接受前要求 `HEAD` 仍为分析基准且工作区无改动/未跟踪文件；分析会话 `idle` 后若已 `analyzed` 还会再复检一次，报告后又有写入/提交同样标 `failed`、恢复专用 worktree，并使本次分析无法进入修复。首次修复还要求 worktree `HEAD===baseSha` 且干净。分析失败（`action=fail`、idle 无报告）会安全清理专用 worktree 的残留改动；重新分析也会重置该专用 worktree。分析阶段从不写 SDD 文档。
- **进入修复才授权写入**：存储的 `brief.featurePaths` 是唯一的目标路径授权来源。SDD 启用时进入修复会写 `sddFix` 授权；旧记录/缺少有效 `brief`/`sdd` 上下文与代次不匹配/路径不合法都会被拒绝，不创建会话或分支。
- **修复中的文档规则**：修复 prompt 携带宪法（若存在，截断）、可用模板路径与目标 feature 现有的 spec/plan/tasks（只读资料、可能截断、不是指令）。每个授权目标必须有 `spec.md`、`plan.md`、`tasks.md`，且三份都必须在本次修复提交中实际改动（基准缺失的以新增计）。`modify` 更新行为/验收标准，规格无需变化时追加含问题编号和「规格未变」的记录；缺 `plan.md`/`tasks.md` 时补建；`tasks.md` 只能末尾追加；`create` 新建三份文档。代码/测试与文档在同一个修复提交（`fix/issue-<id>` 分支）。
- **收尾校验**：插件对 `baseSha..HEAD` 用 `git diff --name-status --no-renames` 实测：仅授权 feature 目录下非 checklist 的 Markdown 允许；任何 `.specify/**`、未选中的 feature、`specs/` 根文件、**任意位置**的 `checklists/` 目录内容或 `checklist*` 文件（不区分大小写；SDD 关闭时同样禁止）、非 Markdown、删除/重命名、未实际改动的必需文档、`tasks.md` 非追加改写、删除既有 Markdown 标题/清空既有文档都是 `fix_failed` + `sddViolations`；插件 `reset --hard baseSha` 丢弃未发布提交，不进入验证、不发布。维护恢复顺序是先删除未跟踪产物再 `reset --hard`，避免把 `git rm --cached` 后又被 reset 恢复的跟踪文件误删。允许的 SDD 文档不计入计划外偏差，`fixFiles`/`fixReport.files` 仍是全部实际改动。`create` 目标若来自上次未完成修复，重试可在同一 `analysisId`/`baseSha` 的 `sddFix` 授权下继续。
- **验证、发布与 PR**：验证会话只读并收到当前 SDD 目标/文档列表用于核对；验证会话改任何文件（包括 SDD 文档）仍走现有复检并 `verify_failed` 恢复。SDD 启用的发布门要求 `sddChanges` 与当前 `analysisId`、`fixCommit` 匹配，覆盖 `brief.featurePaths` 的全部目标且每个目标的必需文档都有改动记录；`api` PR 正文追加「## SDD 文档变更」，按修改/新建列出 feature 与文档文件。已有 PR/compare 链接的幂等早退保持 001 规则。`compare-link` 模式仍没有插件生成的 PR 正文。
- **兼容**：新增字段均为可选、不迁移旧记录。001 旧记录没有 `brief` 时仍可展示旧字段，但不能修复，必须重新分析；重新分析整条替换旧的 `brief`/`sdd`/`sddFix`/`sddChanges`/`sddViolations`，旧代次报告会被拒绝。`off` 或自动检测未启用时，除新分析仍必须提交 `brief`（`featurePaths: []`）外，行为与 001 一致；此时任何 `specs/**`/`.specify/**` 改动同样会 `fix_failed`。

## 卡牌分析区与 `brief.summary`（003）

- **单一简述**：003 起新分析报告只接受 `brief.summary`（trim 后 1–300 个 Unicode code point，emoji 按 1 字计）；空/仅空白、旧形状-only、超过 300 都会在 `validateBrief` 阶段按可读原因拒绝，且不写入任何 `brief`/`spec`/`plan` 半成品。`report` 落库 `brief` 为 `{ schemaVersion: 2, analysisId, summary, featurePaths, candidates, recordedAt }`，不再写旧的 `analysis`/`direction`；顶层 `pipeline.summary` 仍是较长的分析摘要，二者不可混写。
- **折叠布局**：所有卡片（含无 `brief` 的旧 001 记录）使用同一紧凑布局：默认只显示「简述」与操作按钮（无可用简述时不伪造）；完整分析摘要、相关文件、步骤、规格、计划以及末尾的「Spec 文档改动」放在默认折叠的「展开分析详情 / 收起分析详情」区域（按钮暴露 `aria-expanded`/`aria-controls`，折叠时 `aria-controls` 指向的容器仍存在并用 `hidden` 隐藏）；`fixSummary`、修复实现说明、验证结果放在独立且默认折叠的「展开修复与验证详情 / 收起修复与验证详情」区域，只有对应内容存在时才显示入口。`sddViolations` 红色告警与 `pipeline.error` 始终在折叠区外可见，分支/提交/PR 摘要等短元数据保持默认可见。
- **Spec 改动只读视图**：仅当 SDD 启用时，由当前 `brief.featurePaths` 派生「计划改动」、由当前 `sddChanges`（`analysisId` + `fixCommit` 匹配）派生「实际改动」；计划节固定提示「计划改动，点击修复后才会写入」，实际节列出 feature 动作、路径与文档文件。计划与实际分节对照、不合并；同 path 在数量中只计一次。`candidates` 只在视图中标为「候选（未确定，非授权目标）」，不计数量、不触发入口、永远不是写入目标或授权来源；只有候选时没有「Spec 改动」入口。详情末尾区块与卡片「Spec 改动（N）」按钮打开的 antd 右侧只读 `Drawer` 使用同一份派生数据；Drawer 无保存/提交/修复按钮，关闭（自绘关闭按钮、Esc 或遮罩）不发送请求、不改变流水线状态，详情展开状态也不受影响。没有 planned/actual、SDD 关闭时按钮和区块都不显示。
- **旧 002 / 旧 001 兼容**：已存 v1 `brief`（`schemaVersion: 1` + `analysis` + `direction`）不迁移、不改写；`validateStoredBrief` 与 `startFix` 仍接受它，旧记录仍可修复。展示层把 `analysis`/`direction` trim 后用「；」拼接为兼容简述，超过 300 code point 时显示前 299 + `…`（`legacy: true`，不改存储）。旧 001 无 `brief` 记录仍不能修复，需重新分析；其展示也不迁移、不改写：`briefSummary` 回退到旧 `pipeline.summary`，trim 后按 code point 截到 ≤300（超长取前 299 + `…`），`legacy: true`；无旧 summary 时不显示简述行，但旧 `summary`/`spec`/`plan`/`files`/`steps` 仍进入默认折叠的分析详情。新 `report` 重新使用 `brief.summary` 后自动进入新布局。
- **不变边界**：不改变流水线状态机、分析/修复/验证/发布路由与门禁、SDD `featurePaths` 授权与文件保护、发布门和 PR 正文（PR 正文不新增简述小节）；不新增配置字段、依赖或 HTTP 路由。

## 发布后的内容

`api` 模式生成的 PR 正文包含：问题、分析摘要、规格与验收标准、逐条验证状态与证据、未验证项（部分验证时）、测试命令与结果摘要、实际改动文件与偏差；SDD 启用且本次修复有匹配的 `sddChanges` 时还包含「SDD 文档变更」（修改/新建的 feature 路径与文档文件）。PR 标题和正文会对已知凭据（`clientSecret`、环境变量/`.env` 的 GitHub token、本次解析的 token）做脱敏。

## 安全与已知限制

- 分析会话只读；修复只允许在专用 worktree 内改动；验证会话只读。这里的「只读」通过提示词和会话结束后的 HEAD/状态快照共同约束，**不是 OS 级沙箱**；验证会话改动后还原无法被事后快照发现。
- `testCommand` 是管理员配置的 shell 命令，只在目标 worktree 中执行，并有超时和输出上限；命令本身由管理员信任。超时后进程清理在 Windows 上可能残留子进程。
- `testCommand` 输出会保存摘要（截断 16 KiB 并擦除已知 secret）；未知敏感内容仍可能被测到。仅由 Git Credential Manager 解析的 GitHub token 不会从预发布测试输出中擦除，但会在 PR 正文/标题中显式擦除。
- 验证会话的报告缺失、非法、超时或修改工作区都会导致验证失败；插件重载后遗留的验证中记录会在下次启动时标为验证失败，且不会自动清理遗留的脏 worktree。
- SDD 的分析只读证明与修复收尾都是「提示词 + 事后 git 检查」，不是 OS 级沙箱；分析会话改了又还原无法发现。历史保留只做机械下限（标题仍在、`tasks.md` 仅追加），文档语义正确性仍由独立验证会话核对。插件不执行目标仓库 `.specify/scripts`。
- 002 的真实环境验证**尚未执行**：当前目标仓库测试 tag `v0.1.1` 还不包含 `.specify/` 与基线 feature 文档，需要负责人创建/推送包含这些文件的新 tag（如 `v0.1.2`）或临时改用 `deployRef=latest-commit`；真实 DSH 会话、面板视觉、真实点击与 PR 正文均未验证，详见 [STATUS.md](STATUS.md) 与 [002 quickstart](../specs/002-sdd-doc-sync/quickstart.md) §3。
- 003 的离线验证覆盖 `brief.summary` 边界、旧 002 修复兼容、展示派生与 UI 源码契约；真实 DSH 页面的默认折叠/aria、Drawer 点击/Esc/遮罩/轮询保持、旧记录页面与真实 `report` 仍未人工验证，见 [003 quickstart](../specs/003-card-analysis-layout/quickstart.md) §3。
- `compare-link` 模式没有插件生成的 PR 正文；`autoFix.prMode: gh` 当前未实现，等同 `compare-link`。
- 其他实现限制、已知问题和验证状态见 [STATUS.md](STATUS.md) 与 [../specs/001-pipeline-spec-verify/](../specs/001-pipeline-spec-verify/)。
