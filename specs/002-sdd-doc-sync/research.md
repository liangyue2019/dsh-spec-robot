# Research: 目标仓库 Spec Kit 文档兼容

**Feature**: 002-sdd-doc-sync | **Date**: 2026-12-24 | **Spec**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md)

本文件记录 Phase 0 的决策与备选；所有 NEEDS CLARIFICATION 已由 spec 的 Assumptions 与本文件解决。实现事实依据：`index.js`、`pipelineModel.js`、`src/client/*`、`test/*` 当前分支版本（2026-12-24）。

## R1. `brief` 对新分析必填，旧记录只读兼容

- **Decision**: `qq_issue_pipeline report` 对新分析一律要求结构化 `brief`（即使 SDD 关闭也要求，`featurePaths: []`）；校验失败不改状态。`brief` 持久化在 `pipeline.brief`，带插件生成的 `schemaVersion/analysisId/recordedAt`。旧 001 记录没有 `brief` 仍原样展示，`startFix` 与面板修复按钮都以「缺少当前 brief」拒绝/隐藏，必须重新分析。
- **Rationale**: spec FR-003「每次新分析 MUST 提交结构化 brief」、FR-018/Edge「旧记录可读但不可按 002 流程修复」。把 `brief` 与 `analysisId` 绑定可防旧代次混用（FR-016）。旧字段 `summary/files/steps` 继续接受并存储为详情。
- **Alternatives considered**:
  - *SDD 关闭时 brief 可省略*：会放松 FR-003，且让「brief 是必填分析输出」的校验路径分叉；放弃。
  - *在 `spec` 内嵌 brief*：spec 已被 `validateSpec` 严格校验、供验证/PR 使用；brief 是展示与修复授权输入，独立字段更清晰。
  - *旧记录自动迁移/补 brief*：无法凭空产生分析结果；不迁移，符合「旧记录仅可读」。

## R2. `autoFix.sddMode` 取值与「分析时快照」语义

- **Decision**: 配置值用 `auto|off|on`（默认 `auto`）；UI 文案「自动检测（默认）/关闭/强制开启」。在 `startAnalysis` 重置 worktree 到 `baseSha` 后、创建分析会话前解析一次并保存 `pipeline.sdd`（`mode/enabled/hasSpecify/baseSha/analysisId/detectedAt`）。修复使用该快照，不在点击修复时按新配置重新判断；配置变更只影响新分析。`sdd.analysisId` 或 `baseSha` 与当前不符 → `startFix` 拒绝并提示重新分析。
- **Rationale**: FR-001/017 要求三种模式且修改按 volatile 生效；但 FR-016 要求分析与路径/结果按代次绑定。快照让「启用 SDD 的分析」与「其 brief」始终一致，避免分析后改 off 导致有 featurePaths 却不写文档的矛盾。`auto` 以 `.specify/` 目录存在为启用；`on` 强制启用、仍只按工作区实际文件读写、不创建 `.specify/`；`off` 不探测、不读取、不要求任何 SDD 文档。
- **Alternatives considered**:
  - *修复时重读配置*：若分析后改 off/on，brief 与允许写入集合会失配（需要重判或猜测）；放弃，改为要求重新分析。
  - *把模式作为全局状态*：更简单但会破坏代次/可复现性；不采用。
  - *`sddMode` 沿用 spec 字样 `autodetect/force`*：任务与设置选项用 `auto/off/on` 更短且与现有枚举（如 `autoAnalyze`）风格一致；文档标明映射。

## R3. 路径语法与校验

- **Decision**: 合法 feature path 为 `specs/<3+ 位数字>-<slug>`，slug 仅 `[a-z0-9]` 用单个 `-` 连接，整条 ≤120 字符、slug ≤60；先显式拒绝绝对路径、盘符、反斜杠、`.`/`..` 段、尾部 `/`、控制字符/空白，再用正则；`action ∈ {modify,create}`；一次 brief 最多 8 条，重复（大小写不敏感）即错误。`modify` 基准树有 `spec.md`；`create` 基准树完全不存在。`candidates` 可选（≤5，仅展示，不授权写入）。SDD 开 `featurePaths` 非空；SDD 关为空（candidates 也不得出现）。
- **Rationale**: spec FR-004 明确形式与存在性；Spec Kit 的 `create_new_feature.py` 生成 `NNN-name` 小写 slug。用 git 的 `<baseSha>:<path>` 对象检查比文件系统 `existsSync` 更严格：绑定分析基准提交、不受工作区临时文件影响，且能区分 tree/blob。
- **Alternatives considered**:
  - *仅正则不查存在性*：create 可能与已有 feature 冲突、modify 可指向空壳；不满足 FR-004。
  - *允许大写/下划线/中文 slug*：与 Spec Kit 目录命名不一致且 Windows 大小写碰撞风险；放弃。
  - *自动规范化/猜测路径*（去 `./`、补 `specs/`）：容易掩盖幻觉路径；校验应拒绝并让分析重报。

## R4. 分析只读的证明方式

- **Decision**: `report` 接受前用现有 `snapshotWorkspace` 复检：`HEAD === pipeline.baseSha` 且 `git status --porcelain -z` 原始输出为空；不通过则 `status:'failed'`，记录可读 error（含改动/未跟踪文件），恢复 worktree（`reset --hard baseSha` + 删除本次未跟踪文件，复用 `removeWorkspacePaths` 思路）。成功时记录 `analysisWorkspaceCheck`（可选字段）供 UI/审计。`watchAnalysisSession` 仍是「未 report 即失效」的唯一路径；实现可选在 idle 时对已 `analyzed` 且未开始修复的记录再复检一次。
- **Rationale**: FR-002 要求「分析结束前通过工作区检查证明」。现有 001 只在验证阶段有快照（`index.js:2960` 起），分析没有；在 report 时加检查正好卡在分析结论落库前。基线是 `startAnalysis` 已保证的 `baseSha` 干净 worktree，因此无需另存完整快照。
- **Alternatives considered**:
  - *仅在 whenIdle 检查*：report 已把状态改为 `analyzed`，存在短暂可点修复的窗口；放弃。
  - *专用只读 preset/OS 沙箱*：超出本功能范围与 DSH preset 能力；保留为已知限制（与 001 相同）。
  - *依赖会话自己报告只读*：无证据；不采用。

## R5. 修复写入白名单与「历史不得删除」的机械规则

- **Decision**:
  - 允许：本次 `sddFix.targets` 中每个 `specs/<feature>/` 下的 `.md` 文件，排除相对路径含 `checklists` 目录段或文件名以 `checklist` 开头（忽略大小写）的文件；外加 001 原有的代码规则。
  - 禁止：`.specify/**`（宪法/模板/脚本/集成等）、`specs/<其他 feature>/**`、任何 `checklists/**`、`specs/` 根文件、非 `.md` 文件、删除/重命名既有 SDD 文件；SDD 关闭时任何 `specs/`/`.specify/` 改动都失败。
  - 必需文件：每个目标在 HEAD 存在 `spec.md`、`plan.md`、`tasks.md`（modify 时基准没有的 plan/tasks 本次补建；create 时三者新建且非空）。
  - 历史：`tasks.md` 只能追加（CRLF 归一化后新内容以旧内容去尾空白为前缀或完全相同）；其他既有 `.md` 的基准标题行（`^#{1,6}\s`）必须仍存在于新内容中且文件非空。
  - 违规 → `fix_failed` + `reset --hard baseSha`，不进入验证/发布；允许的 SDD 文件不计入 `changeScope` 偏差，越权改动单独拦截。
- **Rationale**: FR-009/010/013/014。用「路径 + git 状态 + 内容下限」可实现的机械规则，避免检查模型语义；白名单比黑名单更能限制写入范围；`tasks.md` 追加可由前缀判断，标题保留能发现整体删除章节。恢复 worktree 与 001 对 forbidden 文件做法一致，避免残留未发布提交。
- **Alternatives considered**:
  - *`<feature>/**` 全部允许*：会放行 `checklists/**` 与任意二进制文件；不满足 FR-013 与最小权限。
  - *spec/plan 也只能追加*：规格变化时需要改写行为/验收标准，不现实；改为「标题保留 + 非空」。
  - *只靠验证会话判断历史删除*：无法在进入验证前 fail-closed；不采用。

## R6. 重试与 `create` 目录已存在

- **Decision**: 引入写入授权记录 `pipeline.sddFix = {schemaVersion, analysisId, baseSha, targets:[{path,action}], startedAt}`，在 `startFix`（or 在 `fixing` 开始时）写入。首次校验时 `create` 目标按基准树必须不存在；重试时若 `create` 路径已在当前 HEAD 存在，只有 `sddFix` 匹配 `analysisId/baseSha` 且包含该 path 才允许继续，否则拒绝并提示重新分析。`startFix` 每次重建 `sddFix`（同值）并清空旧的 `sddChanges/sddViolations`；重新分析整条 pipeline 替换会清除授权。
- **Rationale**: FR-011 明确要求重试不被「目录已存在」误判。仅用目录存在与否判断会把上次自己创建的目录误当冲突，也会把用户/别处创建的目录当合法；授权只来自插件在本次分析中通过校验后的写入，满足最小权限。上次失败若被 `reset --hard baseSha` 恢复到基准，目录消失，下次按新创建处理；若失败提交仍在（如缺 fix_report），目录在 HEAD 且授权仍在，合法续改。
- **Alternatives considered**:
  - *每轮重新按基准树校验 create 并存性*：会误拒重试（FR-011 失败）；不采用。
  - *仅看「目录是否在上次 fixCommit 的 diff 中」*：需要更复杂的历史追踪，授权记录更简单且可展示。
  - *保留上一次的 `sddChanges` 用于重试授权*：失败时已被清空/不可靠；独立授权更清楚。

## R7. 面板展示与修复点击

- **Decision**: 面板新增 `brief` 简述区（分析结果、方向、feature 路径及修改/新建标签、可选候选），并把 `summary/files/steps/spec/plan` 收进显式「分析详情」折叠区；无 brief 旧记录保留旧摘要展示。客户端 `pipelineView.ts` 加 `briefIsCurrent`，`panelActions` 的 fix 需满足（`hasStructuredAnalysis` + `briefIsCurrent`）；旧记录无 brief 不显示修复按钮。点击「修复」仍只 `POST /qq-bot/fix {id}`，Host 端重新校验存储的 brief/sdd，客户端不能传入/覆盖路径。修复后通过 `sddChanges` 展示文档列表，违规时展示 `sddViolations`。
- **Rationale**: FR-006/016 + Assumptions「无 feature 选择器、简述明确列表、点击即接受该列表」。客户端门禁只是 UX 提示，安全依赖 Host 校验。
- **Alternatives considered**:
  - *修复时弹 feature 选择/编辑框*：spec 明确 v1 不做；拒绝。
  - *仅 Host 校验、不隐藏按钮*：点击后才报错，用户困惑且旧记录易误点；客户端同步隐藏（与 001 的按钮门习惯一致）。

## R8. 验证与发布

- **Decision**: 验证会话的 brief 追加 SDD 目标/文档列表供核对（仍是只读、沿用 001 快照与 verdict 规则）；`publishGate` 在 `sdd.enabled` 时要求当前 `sddChanges` 与 `analysisId/fixCommit` 匹配（幂等早退先于该检查）；`buildPullRequestBody` 在匹配时加「SDD 文档变更」小节（feature 路径 + action + 文件），不匹配/旧记录不显示。`computeVerdict`、测试命令、人工确认、push/PR 行为不变。
- **Rationale**: FR-014/015：文档缺失或越权必须挡在验证/发布前（收尾已挡），发布门再做一次一致的持久化校验防旧/坏记录；PR 正文让评审者看到文档变更。幂等早退保护旧 PR/compare 链接（FR-018）。
- **Alternatives considered**:
  - *增加新验证 AC/总体结论*：spec 明确验证规则保持 001；不引入。
  - *在 publishFix 内另行 Read 文件*：发布门应是存储状态的纯判断；文件校验已在 fix 收尾做过（fixCommit 不变），不需要再次 git 读；更可测。

## R9. 持久化形状与代次

- **Decision**: 只新增可选字段：`pipeline.sdd`、`pipeline.brief`、`pipeline.sddFix`、`pipeline.sddChanges`、`pipeline.sddViolations`、可选的 `analysisWorkspaceCheck`。不新增状态、不改数据库/文件格式；所有新字段带 `analysisId`（`sddChanges` 另带 `fixCommit`）。`sddChanges.features = [{path, action, files[], created[]}]`。`startAnalysis` 现有整条替换（`index.js:2182`）自然清除所有旧代字段。详见 [data-model.md](./data-model.md)。
- **Rationale**: FR-016 要求按代次绑定且旧记录可读；可选的加字段方式对 001 数据零迁移。状态机沿用 001，减少 UI/流程风险。
- **Alternatives considered**:
  - *新建 `pipeline.sddHistory` 数组保存多次分析*：需求只要求当前代次不混用；整条替换已满足，历史无消费方，徒增复杂。
  - *新状态 `sdd_invalid`*：需要 UI/门禁/恢复全改，收益低；用 `failed`/`fix_failed` + `sddViolations` 已足够。

## R10. 测试与文档影响

- **Decision**: 纯逻辑放 `test/pipeline-model.mjs` / `test/pipeline-view.mjs`；设置计数 `4/7/11 → 4/7/12` 明确改 `test/settings-model.mjs:30-42`；集成用临时 git fixture + 假会话（扩展现有 `createRepoFixture`/`createPipelineHarness`）。现有 `test/smoke.mjs` 所有 `report` 调用（含工具级合成记录）补 `brief` 与所需 git/sdd 上下文。实现后同步 `docs/CONFIGURATION.md`（sddMode）、`docs/AUTO-FIX.md`、`docs/STATUS.md`、`docs/DEVELOPMENT.md`、`README.md` 的计数/说明。真实环境验证不在 `pnpm test`，需目标仓库 tag 含 `.specify/` 后另做。
- **Rationale**: 宪法 III（证据先于结论）与现有测试布局；新行为必须有离线覆盖。设置计数是刻意的契约变化，必须显式更新而非偷偷放过。
- **Alternatives considered**: 新开测试脚本 → 需改 `package.json` 的 `test` 脚本与文档计数，收益低；沿用现有四个脚本。

## 未决问题

无（NEEDS CLARIFICATION = 0）。spec 的 Assumptions 与本文件决策已覆盖边界；实现若发现真实 Spec Kit 模板/路径惯例与 R3 冲突，以不破坏 spec FR-004 的兼容处理并在任务阶段记录。
