# Feature Specification: 问题卡牌分析区优化（简述 / 分析详情 / Spec 改动）

**Feature Branch**: `003-card-analysis-layout`

**Created**: 2026-12-25

**Status**: Draft

**Input**: 用户要求：问题面板的卡牌把分析内容分成三块：1）简述，最多 300 字，简述 bug 原因或优化方向；2）分析详情，展示优化/修复细节，默认收起、点击展开；3）涉及 Spec Kit 的文档改动目录（如果有），展示在分析详情里，同时通过「Spec 改动」按钮点击查看。

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 简述只保留 300 字内的结论 (Priority: P1)

用户看问题卡牌时，最先只看到一句简洁的简述：bug 说明原因或影响，优化问题说明优化方向。简述始终可见，不超过 300 字，不混入实现步骤、相关文件清单或 feature 路径。较长的内容在「分析详情」里查看。

**Why this priority**: 当前卡牌把分析结果、方向、feature 路径和实现建议同时展示，过长且重点不突出；简述是每张卡片的阅读入口。

**Independent Test**: 通过 `qq_issue_pipeline report` 分别提交 300 字、301 字、带 emoji 的简述和旧格式 brief，检查校验结果、存储字段及卡牌简述显示。

**Acceptance Scenarios**:

1. **Given** 新的分析报告，**When** 提交 `brief.summary` 为 1–300 字符，**Then** 报告可以接受，卡牌默认可见的「简述」展示这段文字。
2. **Given** 新分析报告，**When** `brief.summary` 为 301 字符或空字符串，**Then** 报告被拒绝并给出「简述最多 300 字」等可读原因，不写入半成品记录；分析会话可以压缩后重新提交。
3. **Given** 一条新格式的 bug 分析，**When** 展示简述，**Then** 内容说明根因/疑似根因或影响，不重复验收标准、文件清单和长实现方案；优化问题的简述说明优化方向或目标。
4. **Given** 一条旧 002 记录只有 `analysis` / `direction`，**When** 打开卡牌，**Then** 仍能显示一个至多 300 字的兼容简述，旧记录不被改写，且修复入口不因缺少新字段而失效。
5. **Given** 一条旧 001 记录没有 `brief`，只有旧 `pipeline.summary` / `spec` / `plan` 等字段，**When** 打开卡牌，**Then** 用旧 `summary` 截取不超过 300 字的兼容简述；规格/计划/长摘要默认折叠在分析详情里；旧存储不被改写。没有旧 summary 时不伪造简述，但旧分析详情仍可展开查看。

### User Story 2 - 分析详情默认收起、按需展开 (Priority: P2)

用户点击「展开分析详情」后，才看到完整分析内容：长分析摘要、相关文件/步骤、规格、计划和 Spec 文档改动；再次点击可以收起。

**Why this priority**: 大多数时候只需看简述；完整细节保留但不占默认阅读空间。

**Independent Test**: 渲染新 002 卡牌、旧 001 卡牌（含 #7 这类只有 summary/spec/plan 的记录）和失败记录，检查初始状态不显示分析详情，点击展开后显示完整摘要、文件、步骤、spec、plan 和 Spec 改动区块；旧记录也默认折叠。

**Acceptance Scenarios**:

1. **Given** 有新 `brief` 或旧 `summary`/`spec`/`plan` 的分析记录，**When** 卡牌首次出现，**Then** 分析详情默认折叠；「展开分析详情」按钮可点击并显示 `aria-expanded` 状态。
2. **Given** 展开详情，**When** 查看内容，**Then** 能看到长分析摘要、相关文件、步骤、spec、plan；没有相关字段时不显示空标题。
3. **Given** 详情已展开，**When** 再次点击按钮，**Then** 详情收起；按钮文案在「展开分析详情」「收起分析详情」间切换。
4. **Given** 修复说明、修复报告或验证结果，**When** 查看卡牌，**Then** 它们在独立于「分析详情」的「修复与验证详情」区域展示且默认折叠；展开后才显示长内容，不塞进分析详情；详情的内容与状态不影响修复/验证/发布按钮。

### User Story 3 - Spec 文档改动目录可单独查看 (Priority: P3)

只要本问题涉及 Spec Kit 文档，就有一个「Spec 改动」入口：分析完成后未修复时，它展示计划修改或新建的 feature 目录；修复完成后展示实际改动的 feature 目录和文档文件。相同内容也出现在「分析详情」里。

**Why this priority**: 用户需要知道修复会动哪些规格文档、实际又改了哪些文件，而不用打开长详情或翻找文件。

**Independent Test**: 用仅计划、已有实际 `sddChanges`、二者都有、没有 SDD 数据、带候选问题五类 fixture 检查按钮显隐、Drawer/Modal 内容、详情内区块及无副作用。

**Acceptance Scenarios**:

1. **Given** 分析完成且 `brief.featurePaths` 非空、尚未修复，**When** 查看卡牌，**Then** 显示「Spec 改动」按钮；打开后按 feature 路径列出动作（修改/新建）与路径，注明「计划改动，点击修复后才会写入」。
2. **Given** 修复完成且有当前 `sddChanges`，**When** 打开「Spec 改动」，**Then** 展示每个 feature 的动作、路径以及对应的文档文件（spec.md、plan.md、tasks.md 等）；计划路径可按同一分组对照查看。
3. **Given** 没有 `brief.featurePaths`、没有当前 `sddChanges`，或 SDD 关闭，**When** 查看卡牌，**Then** 不显示「Spec 改动」按钮和详情内区块。
4. **Given** 有「Spec 改动」按钮，**When** 点击，**Then** 打开只读的 Drawer/Modal（或等效查看层）展示与详情内相同的数据；不发送请求、不改变流水线状态，可用关闭按钮或 Esc 关闭。
5. **Given** 有 `brief.candidates`，**When** 查看 Spec 改动，**Then** 候选路径标为「候选（未确定，非授权目标）」而不是实际改动。
6. **Given** `sddViolations` 非空，**When** 查看卡牌，**Then** 原有红色校验提示仍在详情外可见，不被折叠隐藏。

### Edge Cases

- `brief.summary` 恰为 300 个 Unicode code point 通过，301 个拒绝；空字符串、仅空白或超过 300 的旧格式兼容文本不得作为新报告接受。
- 旧 002 `analysis` / `direction` 拼接后的兼容简述超过 300 字时，UI 只显示 300 字以内的可读截断（带省略标记），不修改存储记录。
- 旧 001 的 `pipeline.summary` 超过 300 字时同样只显示兼容截断；旧 `summary`/`spec`/`plan`/`fixSummary`/`fixReport`/`verification` 均不重写，转入默认折叠区。分析失败记录、只有 spec/plan 没有 brief 的记录、仅验证完成记录都不应因新组件报错或无法操作。
- 只计划、只实际、两者都有、都有但路径重复、候选为空/非空、SDD 关闭等情况都需有明确测试。
- 卡牌刷新（15 秒轮询）不应重置正在查看的局部详情/弹层状态，或者应保持可预测状态；展开/关闭不得触发后端动作。
- 刷新/重新分析后，旧的 `sddChanges` 或旧 `brief` 不能出现在新卡牌中（沿用现有分析代次过滤）。

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `qq_issue_pipeline report` 的新分析 MUST 提交 `brief.summary` 单一简述字段；1–300 个 Unicode code point（trim 后），`>300` MUST 被拒绝并返回明确错误，不静默截断。
- **FR-002**: 简述语义 MUST 按问题类型给出结论：bug 描述根因/疑似根因或影响，优化问题描述优化方向/目标；不得把长实现步骤、完整文件清单或验收标准复制进简述。
- **FR-003**: 分析提示词和 `qq_issue_pipeline` 的 `brief` schema MUST 改用 `summary`，并明确字数上限；长分析摘要仍使用现有 `summary`，spec/plan/files/steps 等详细数据保持原字段。
- **FR-004**: 卡牌存在可用简述时（新 `brief.summary`、旧 002 `analysis`/`direction` 或旧 001 `pipeline.summary` 兼容派生）MUST 默认展示「简述」区块（≤300 字），不得在简述区显示 `featurePaths`、`candidates`、规格或计划；候选只在 Spec 改动区块内展示。
- **FR-005**: 旧 002 记录仅有 `analysis` / `direction` 时 MUST 可读：前端生成最多 300 字的兼容简述；旧 001 无 `brief` 记录 MUST 从旧 `pipeline.summary` 派生最多 300 字的兼容简述（截断只发生在显示层），旧记录的存储内容不得被迁移改写，旧 002 记录的修复入口与 Host 校验保持兼容；旧 001 没有 summary 时不伪造简述。
- **FR-006**: 有分析内容（新 `brief`，或旧 `summary`/`spec`/`plan`/相关文件/步骤）的卡牌 MUST 默认折叠分析详情；用户点击「展开分析详情」后显示完整分析摘要、文件、步骤、spec、plan（有数据才显示），再次点击收起；按钮 MUST 暴露可访问的展开状态。旧 001 记录（含 #7）不得绕过折叠。
- **FR-007**: 分析详情内 MUST 在末尾包含「Spec 文档改动」区块（如果有数据）；内容与「Spec 改动」按钮打开的内容同源，包含计划/实际 feature 路径、修改/新建动作及实际文档文件。
- **FR-008**: 卡牌 MUST 在 `brief.featurePaths` 非空或当前 `sddChanges` 有变更时显示「Spec 改动」按钮（可带数量）；没有相关数据时 MUST 隐藏按钮与区块；点击仅打开只读查看层，不产生 POST/流水线状态变化。
- **FR-009**: 「Spec 改动」查看层 MUST 区分分析阶段的计划改动和修复后的实际文档改动：计划显示路径/动作与「尚未写入」说明，实际显示路径/动作/文件；候选路径 MUST 标为未确定且不得混同为已授权/已改动。
- **FR-010**: `sddViolations` 的现有错误展示 MUST 保持可见且不被折叠；`fixSummary` / `fixReport` / `verification` MUST 放在独立于分析详情的「修复与验证详情」折叠区域并默认收起（有内容时显示入口），不并入分析详情；详情展开状态不影响流水线动作。无相关数据时该区域 MUST 隐藏。
- **FR-011**: 本功能 MUST 不改变流水线状态机、分析/修复/验证/发布路由与门禁、SDD 路径授权与文件保护规则；不新增依赖、不改变 React external 和构建守卫。
- **FR-012**: 后端校验、客户端纯视图逻辑、显示层和兼容路径 MUST 有离线测试；必须运行并通过现有质量门（`pnpm test`、`pnpm typecheck`、`pnpm build`），并重新生成 `dist/client.js`。
- **FR-013**: 相关用户文档 MUST 更新：`brief.summary` 的 300 字限制、三块卡牌布局、旧记录兼容和「Spec 改动」入口语义。

### Key Entities

- **分析简述（brief）**：`summary`（新分析的 ≤300 字结论）、`featurePaths`、`candidates`；旧记录可有 `analysis`/`direction` 兼容字段。
- **分析详情**：完整分析摘要、相关文件和步骤、结构化 spec、plan 以及 Spec 文档改动区块。
- **Spec 文档改动视图**：由 `brief.featurePaths`（计划）和当前 `sddChanges`（实际）派生的只读展示数据，含 feature 路径、动作、文件清单、候选。
- **简述显示模型**：从新/旧 brief 派生的 `{summary, truncated, legacy}` 数据，供卡牌简述区渲染。

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 新分析报告无法写入超过 300 字符的 `brief.summary`；300/301 边界和 emoji 计数有自动化测试覆盖。
- **SC-002**: 新 002 与旧 001 卡牌打开时，默认只显示简述（旧记录为兼容派生）与操作按钮，不显示完整分析详情；点击后可以查看完整详情，再次点击可收起。修复/验证长内容也默认折叠。
- **SC-003**: 四类 Spec 数据状态（无数据 / 仅计划 / 仅实际 / 计划+实际）对应的按钮显隐与内容均通过自动化测试，按钮打开查看层不会改变问题记录。
- **SC-004**: 旧 001/002 记录可正常显示和操作，不被新字段要求破坏；旧 001 记录同样应用默认折叠布局（不重写存储、不伪造新字段）；现有 001/002 测试与发布门保持通过。
- **SC-005**: `pnpm test`、`pnpm typecheck`、`pnpm build` 通过，`dist/client.js` 随源码更新；README、配置/自动修复/状态文档反映新的简述与展示规则。

## Assumptions

- 新分析用 `brief.summary` 取代 `analysis` + `direction` 两栏；旧字段仅为兼容读取，不要求模型继续填写。
- 本次不新增 feature 选择/edit UI；feature 路径仍来自分析结果，写入仍只在点击「修复」后发生。
- 「Spec 改动」查看层使用现有 antd Drawer/Modal 之一，优先复用现有 `SettingsDrawer` 交互风格；具体组件由实现阶段按包体与可用性决定。
- 旧 001 没有 `brief` 的记录也应用 003 的紧凑布局：简述由旧 `pipeline.summary` 显示层截取，旧 summary/spec/plan 等放入可折叠的分析详情，旧 fixSummary/fixReport/verification 放入独立的「修复与验证详情」折叠区；不迁移/改写旧存储。
- 计划/实际展示只读派生自现有 `brief` 与 `sddChanges`，不新增持久化集合或后端接口。
- 真实面板的视觉与点击最终仍需人工验证；离线验证覆盖视图数据和组件行为。
