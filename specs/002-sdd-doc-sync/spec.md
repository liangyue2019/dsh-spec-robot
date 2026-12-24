# Feature Specification: 目标仓库 Spec Kit 文档兼容

**Feature Branch**: `002-sdd-doc-sync`

**Created**: 2026-12-24

**Status**: Draft

**Input**: 用户要求：自动修复流水线兼容目标仓库的 `.specify/` 与 Spec Kit 文档；分析阶段只读地给出简述（分析结果、修复/优化方向、涉及修改或新增的 feature 路径），详细内容放分析详情；只有用户点击「修复」后才更新或新建 `specs/<feature>/spec.md`、`plan.md`、`tasks.md` 等文档。测试仓库 `agent-usage-statistics` 已补齐 `.specify/` 与基线 feature 文档。

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 分析给出 SDD 影响简述，但不改任何文档 (Priority: P1)

项目负责人在目标仓库启用了 Spec Kit 或已有 `.specify/` 时，分析一条问题后，面板的「分析简述」能直接回答：分析结果是什么、修复/优化方向是什么、会修改或新增哪些 feature 路径。详细规格、计划、代码依据和验证方案仍在可单独查看的「分析详情」中。整个分析过程是只读的，不修改目标仓库的 `.specify/`、`specs/` 或代码。

**Why this priority**: 让用户在点击修复前就能判断影响哪个 feature、是否需要新建 feature；同时保证分析没有写副作用。

**Independent Test**: 对带 `.specify/` 的临时仓库启动分析（假会话），分别提供已有 feature、无匹配 feature、以及没有 `.specify/` 的情况，检查分析结果、简述字段和文件未变化。

**Acceptance Scenarios**:

1. **Given** 目标仓库 worktree 的 `baseSha` 上存在 `.specify/` 和 `specs/<feature>/spec.md`，**When** 分析完成，**Then** 分析简述包含分析结果、修复/优化方向、以及 `featurePaths`（每项含 `path` 与 `action=modify|create`），分析详情仍包含完整 spec、plan、文件和验证步骤。
2. **Given** 分析完成，**When** 检查目标仓库 worktree，**Then** 分析没有修改、新增或删除 `specs/`、`.specify/` 下的任何文件或代码文件。
3. **Given** 目标仓库有 `.specify/` 但没有匹配已有 feature 的文档，**When** 分析认为需要新 feature，**Then** 简述给出一个合法的新路径（`specs/<NNN>-<slug>`，`action=create`）；分析不能确定时不得臆造路径，必须阻止该问题进入可修复状态并说明原因。
4. **Given** 目标仓库没有 `.specify/` 且没有强制开启 SDD，或配置关闭 SDD，**When** 分析完成，**Then** `featurePaths` 为空、不读写 SDD 文档，除新增强制的 `brief` 外其余行为与 001 流水线一致。
5. **Given** 一条 001 产生的旧分析记录没有 `brief` 字段，**When** 查看记录，**Then** 旧字段仍可展示；重新分析后才能按 002 规则获得简述并进行修复。
6. **Given** 存在多个候选 feature 或 feature 路径无法唯一确定，**When** 分析给出候选，**Then** 候选在简述中可见；未解决歧义前不得把无依据的 feature 路径当成确定结果。

### User Story 2 - 点击「修复」后才更新或创建 SDD 文档 (Priority: P2)

用户审阅简述后点击「修复」。此前的分析没有写任何文档；点击是唯一触发 SDD 文档写入的动作。修复会话按分析确定的 feature 列表处理文档，然后在同一 worktree 中实现代码与测试。

**Why this priority**: 规格是用户可见的承诺，必须在用户明确授权修复后才变更，避免分析阶段擅自改动文档或选错 feature。

**Independent Test**: 在带 `.specify/` 的临时仓库上，对已有 feature 和新 feature 两类分析结果触发修复（假会话），检查文档更新/创建、允许路径、禁止路径、重试以及 off 模式下的行为。

**Acceptance Scenarios**:

1. **Given** 当前分析为 SDD 启用且简述列出一个 `modify` 的已有 feature，**When** 用户点击「修复」并完成，**Then** 该 feature 的 `spec.md` 被更新（需求变化则改验收标准/行为；规格未变则追加本次问题与“规格不变”的记录），`plan.md` 更新根因/方案，`tasks.md` 追加本次任务，且代码/测试改动与文档改动在同一修复分支和提交中。
2. **Given** 当前分析为 SDD 启用且简述列出 `create` 的新 feature 路径，**When** 用户点击「修复」并完成，**Then** 该路径下生成 `spec.md`、`plan.md`、`tasks.md`，没有覆盖其他已有 feature；原路径在基准版本中已存在时不得按 `create` 处理。
3. **Given** 某个已有 feature 缺少 `plan.md` 或 `tasks.md`，**When** 点击修复，**Then** 插件为该 feature 创建缺少的文件，并保持 `spec.md` 的历史内容。
4. **Given** 当前问题是 SDD 启用但分析没有给出任何有效 feature 路径，**When** 请求修复，**Then** 修复被拒绝并给出原因，不创建修复会话/提交，不修改 `.specify/`。
5. **Given** 配置 `autoFix.sddMode=off`，或目标仓库没有 `.specify/` 且模式为自动，**When** 点击修复，**Then** 不修改/创建任何 `specs/` 文档；除新分析需带 `brief` 外，修复行为与 001 一致。
6. **Given** 修复会话试图修改 `.specify/**`、`specs/<其他 feature>/**`、`checklists/**` 或删除/重写不相关历史内容，**When** 插件做修复收尾校验，**Then** 该修改不能被静默接受：标记为偏差/失败，且不进入自动发布。
7. **Given** 上一次修复失败后用户再次点击修复，**When** 上一次尝试已经创建了新 feature 目录，**Then** 重试可以继续在该目录更新文档，不因目录已存在而误判为冲突。
8. **Given** 修复完成，**When** 查看问题记录、面板和 PR（api 模式）**Then** 能看出修改/新建了哪些 SDD 文档；PR 正文包含该列表；不会修改 `.specify/memory/constitution.md`、`.specify/templates/**`、`.specify/scripts/**`。

### User Story 3 - SDD 模式设置与发布展示 (Priority: P3)

项目负责人可以在设置中选择自动检测或关闭/强制开启 SDD 兼容，并能在面板简述、分析详情、修复说明和 PR 正文中看到 SDD 相关结果。

**Why this priority**: 让没有 `.specify/` 或想临时关闭的仓库可控，并让评审者理解文档变化。

**Independent Test**: 测试设置表单字段与校验、`auto`/`off`/`on` 三种模式下的检测结果，以及面板/PR 文本。

**Acceptance Scenarios**:

1. **Given** 自动修复设置，**When** 查看「自动修复」tab，**Then** 有 SDD 模式字段（自动检测 / 关闭 / 强制开启），默认自动检测。
2. **Given** `auto`，**When** 目标 worktree 存在 `.specify/`，**Then** SDD 启用；不存在则不启用并保持原行为。
3. **Given** `on`，**When** 目标 worktree 没有 `.specify/`，**Then** 仍允许基于 `specs/` 做 SDD 文档读写（`specs/` 不存在时允许提出新 feature 路径），但不会自动创建 `.specify/` 宪法/模板。
4. **Given** `off`，**When** 目标 worktree 有 `.specify/`，**Then** 流水线不读取、不修改、不要求任何 SDD 文档。
5. **Given** 分析简述含 feature 路径，**When** 查看面板，**Then** 路径和动作（修改/新建）以可读方式展示；详情区仍可展开完整 spec、plan、证据与验证计划。

### Edge Cases

- `.specify/` 存在但 `specs/` 为空：分析可以提议新 feature 路径；不能在没有路径时点击修复。
- 新 feature 路径不符合 `specs/<NNN>-<slug>`、越出仓库（绝对路径/`..`）、与已有目录冲突：分析报告被拒绝或修复被拒绝，不写文件。
- 多个 feature 路径：全部按分析结果处理；任一不合法则整次修复失败，不部分写入。
- 分析后目标仓库基准变化或重新分析：旧 `brief`/feature 路径/修复结果失效；必须针对新分析重新确定路径。
- 质量清单 `checklists/`：不得自动修改/勾选；修复若改动它们必须被拦截。
- 旧版 001 记录没有 `brief`：可读但不可按 002 流程修复，需重新分析；已有 PR/发布链接不受影响。
- SDD 文档更新不得删除既有历史内容；`tasks.md` 追加而非整体重写。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: 系统 MUST 判断目标仓库当前分析 worktree 是否有 SDD 文档：`autoFix.sddMode=auto` 时以 `.specify/` 目录存在为启用条件；`off` 时禁用；`on` 时强制启用但仍按现有工作区实际文件读写，不自动创建 `.specify/`。
- **FR-002**: 分析 MUST 只读，不得修改或新增目标仓库的代码、`.specify/`、`specs/` 文件；分析结束提交报告时，插件 MUST 复检 worktree 的 HEAD 仍为分析基准且工作区没有改动/未跟踪文件，违规报告 MUST 被拒绝并标记分析失败。为使违规分析可重试，插件可在拒绝后用 git 恢复该专用 worktree；该恢复是插件的强制措施，不属于分析会话的写入。
- **FR-003**: 每次新分析 MUST 提交结构化 `brief`，至少包含：`analysis`（分析结果简述）、`direction`（修复/优化方向简述）、`featurePaths`（数组，元素含 `path` 与 `action: modify|create`）；详细内容继续放在分析详情（spec、plan、文件/行号、步骤）中。
- **FR-004**: 在 SDD 启用时，`brief.featurePaths` MUST 非空；每个 `path` 为仓库相对路径，位于 `specs/` 下且匹配 `specs/<3位及以上数字>-<slug>` 形式；`modify` 目标在基准 worktree 中存在 `spec.md`，`create` 目标在基准 worktree 中不存在目录；不合法时分析报告被拒绝并给出可读原因。
- **FR-005**: 在 SDD 关闭时，`featurePaths` MUST 为空；系统不得要求、读取或修改 `.specify/`、`specs/`。
- **FR-006**: 分析简述 MUST 在面板中显示分析结果、修复/优化方向以及 feature 路径和动作；详细 spec/plan/文件/步骤 MUST 在「分析详情」区域可查看。
- **FR-007**: 只有用户点击「修复」后才能创建/修改 SDD 文档；分析、验证、发布或后台恢复都不得写这些文档。
- **FR-008**: SDD 启用且用户点击修复时，修复 MUST 先在选定的 feature 路径写入/更新文档，再把代码/测试改动放在同一修复分支和提交中。
- **FR-009**: 对 `modify` 的已有 feature，修复 MUST 更新 `spec.md`（需求变化时更新行为与验收标准；规格无需变化时追加包含问题编号与“规格未变”的说明）、更新 `plan.md`，并更新/追加 `tasks.md`；三份文档 MUST 均产生实际文件改动（基准中缺失的文档以创建计）；缺少的 `plan.md`/`tasks.md` 必须创建。
- **FR-010**: 对 `create` 的新 feature，修复 MUST 在指定路径创建 `spec.md`、`plan.md`、`tasks.md` 三份文件，不得覆盖其他 feature 或基准中已存在的目标路径；已存在的目标在基准版本中应按冲突处理。
- **FR-011**: 修复尝试中若之前已创建新 feature 目录且仍在本分析代次内，重试修复 MUST 可以继续修改该目录，不得因目录已存在拒绝。
- **FR-012**: 修复会话 MUST 获得 `.specify/memory/constitution.md`（若存在）、目标 feature 的现有 spec/plan/tasks、可用的 `.specify/templates/`、本次结构化 spec/plan 与目标路径；文档更新规则要明确禁止重写历史、禁止修改受保护文件。
- **FR-013**: 修复收尾 MUST 用 git 校验实际文档改动：只允许 `specs/<feature>/` 下选定路径的 SDD Markdown 文档（spec、plan、tasks 及该 feature 的非 checklist 相关 Markdown）；禁止修改/删除 `.specify/**`、`specs/` 下未选中的 feature、任何 `checklists/` 目录或清单文件；禁止删除既有章节或整体重写历史，但允许在既有章节内更新相关条目并追加变更记录/任务。
- **FR-014**: 若 SDD 启用但缺少有效 feature 路径、所选路径无效、修复后所需文档缺失或三份文档未全部实际改动、或出现受保护/越权 SDD 改动，系统 MUST 阻止该修复进入验证和发布（标记失败并给出可读原因）；`sddChanges` 记录的目标/文件 MUST 与 `brief.featurePaths` 一致，发布门 MUST 校验这一点。
- **FR-015**: 验证与发布流程 MUST 保持 001 规则；PR 正文（`prMode=api`）MUST 包含 SDD 修改/新建的 feature 路径和文档文件列表（SDD 关闭时可不展示）。
- **FR-016**: 问题记录 MUST 持久化与当前分析绑定的 SDD 上下文、feature 路径以及修复产生的 SDD 文档改动；重新分析、基准变化或发布后旧路径/旧结果不得混用。
- **FR-017**: 设置表单和配置 schema MUST 提供 `autoFix.sddMode`（`auto` / `off` / `on`），默认 `auto`；模式在每个分析启动时快照到该分析的 SDD 上下文，配置修改只影响之后开始的新分析，已有分析需重新分析才会改变模式。
- **FR-018**: 001 的旧记录（没有 `brief`/SDD 字段） MUST 仍可读取和展示；已有 PR/发布结果不能被破坏；旧分析结果重新分析前不可按 002 流程修复。
- **FR-019**: 本功能 MUST 保持 001 的结构化 spec/plan、修复、独立验证、发布门与失败处理，不改变“不会推 main/不会自动合并”的边界。
- **FR-020**: 本功能 MUST 不新增运行时依赖，不改变 Host/客户端构建守卫和 React external 规则；所有新增逻辑须有离线测试覆盖。

### Key Entities

- **分析简述（brief）**：本次分析的简短结论，包含 analysis、direction 和 featurePaths；用于面板简述与用户点击修复前审阅。
- **Feature 路径项**：`path` 与 `action`（modify/create）；指向目标仓库 `specs/` 下的 feature 目录。
- **SDD 上下文**：本次分析 worktree 的 SDD 是否启用、模式、仓库、基准 commit 以及校验后的 feature 路径。
- **SDD 文档改动记录**：修复实际修改/创建的 feature 文档路径列表，随修复结果、面板和 PR 展示。
- **修复结果**：代码/测试改动加可选 SDD 文档改动，和同一 `fixCommit` 绑定。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 对带 `.specify/` 的目标仓库分析，面板简述包含结果、方向和至少一个合法的修改/新建 feature 路径；分析前后目标仓库文件无任何变化（Git 状态可核对）。
- **SC-002**: 在 SDD 启用的修复中，所有选定 feature 的所需文档（spec/plan/tasks）均存在、均产生实际改动且属于同一修复提交；`auto`/off 模式下的无 SDD 修复行为与 001 一致（除新分析需带 `brief` 外，由测试覆盖）。
- **SC-003**: 受保护路径（`.specify/**`、其他 feature、checklists）和非法/越权文档改动不会进入发布；无有效 feature 路径时修复会话不会启动（测试覆盖）。
- **SC-004**: 设置表单显示 SDD 模式字段；auto/off/on 三种检测结果可通过测试区分；面板和 PR 能列出 SDD 文档改动。
- **SC-005**: 现有 001 测试全部保持通过，新增离线测试覆盖：检测/模式、简述与 feature 路径校验、文档更新/新建、受保护文件拦截、重试、旧记录兼容。

## Assumptions

- 本版不新增单独的 feature 选择界面；分析简述明确列出 feature 路径，作者/用户点击「修复」表示接受按该列表写入。若分析无法确定合法路径，应让分析失败或需要重新分析，不在修复时猜测。
- `autoFix.sddMode=on` 主要用于没有 `.specify/` 但希望写 `specs/` 的仓库；不会自动创建 `.specify/` 的宪法、模板和脚本。
- SDD 文档的语义由分析/修复会话生成并由插件校验路径、文件集合和工作区边界；插件不解析需求语义或判断验收标准是否正确。
- 目标仓库的 `.specify/scripts` 不参与流水线执行；插件不调用目标仓库的 Spec Kit 脚本。
- 真实环境验证需要目标仓库更新测试 tag，使 `.specify/` 与基线 feature 文档可达；离线测试使用临时 git 仓库 fixture。
