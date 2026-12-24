# 独立验证与发布门需求质量检查清单：修复流水线的结构化规格与独立验证

**Purpose**: 在实现前评审独立验证、逐条验收证据、发布门及小型 SDD 闭环的需求是否完整、可判定、一致且可验证
**Created**: 2026-12-24
**Feature**: [spec.md](../spec.md)

**Note**: 本清单聚焦独立验证、证据、发布门与全流程状态。`tasks.md` 尚未生成；本清单基于 spec、plan、research、data-model、contracts 与 quickstart 编制，供负责人在进入任务拆分/实现前评审。
**Review Ownership**: 本清单是由 `/speckit-checklist` 生成的需求质量评审产物，由评审人持有。只有在评审人确认某项需求质量判据已满足时才可标 `[x]`。
**Marker Semantics**: `[x]` 仅表示需求质量判据经评审确认，不表示实现工作已完成。

## 验收标准与证据质量

- [ ] CHK001 - 是否把“可验证的验收标准”具体化为可审查的构成要求（前置/输入、操作、可观察结果），而不是仅校验 `text` 非空且长度受限？ [Clarity, Gap, Spec §FR-001/002; data-model §3.1]
- [ ] CHK002 - 对 `verifyBy=manual` 的验收标准，规范是否明确谁有权判定 `pass`、需要什么人工证据，以及 AI 验证会话能否直接将其标为通过并触发自动发布？ [Gap, Conflict, Spec §FR-002/019, §US3-3; data-model §3.4]
- [ ] CHK003 - 对于 `verifyBy=automated` 的验收标准，规范是否要求每个 `pass` 可追溯到具体测试用例/断言及其本次执行结果，而非由全局测试命令退出 0 和任意非空 `evidence` 支撑？ [Measurability, Gap, Spec §FR-003/017/019; plan §3.3]
- [ ] CHK004 - `pass`、`fail`、`unverified` 的判定边界是否有明确、互斥的定义（例如有反例时为何是 `fail` 而非 `unverified`，未配置测试命令时哪些项应为 `unverified`），能否防止仅靠选择状态标签左右结论？ [Clarity, Ambiguity, Spec §FR-018/019; data-model §3.4/3.6]
- [ ] CHK005 - “对应证据”的最低可核对标准是否定义（文件/行、diff、测试名/断言、命令输出或复现步骤），足以让未重跑验证的评审判断它确实支持该验收标准？ [Clarity, Measurability, Spec §FR-018/025, SC-003; data-model §3.4]
- [ ] CHK006 - 每条 `verificationPlan.how` 与最终验证证据之间是否要求逐项对应，并对无法按计划验证的项目规定说明或状态变化，而不是只检查 `how` 非空？ [Coverage, Gap, Spec §FR-003/015; data-model §2.2/3.2]

## 状态机与失败路径

- [ ] CHK007 - 验证阶段各类技术失败（报告缺失/非法/漏项/空证据、会话创建失败或中断、会话超时、工作区改动、测试非零/信号终止/超时/启动失败）是否逐一规定了终态、持久化原因和可重试动作，并形成可评审的失败矩阵？ [Completeness, Spec §US3-6, §FR-020/021/029; plan §状态机; data-model §4.2]
- [ ] CHK008 - 对没有合法验证报告的技术失败，`VerificationResult` 的必需结构是否仍满足“`criteria` 恰好覆盖全部 AC”的不变量（例如统一生成 `unverified` 及原因），还是允许缺失或部分 `criteria`？ [Consistency, Gap, Spec §FR-018/021/027; data-model §2.5/3.4/4.2]
- [ ] CHK009 - 当测试命令先失败或超时，规范是否明确验证会话是否仍创建、逐条 AC 结论由验证会话给出还是由插件合成，以及任何 `pass` 证据都不能覆盖测试失败的约束？ [Clarity, Gap, Spec §FR-017–020; plan §1 数据流]
- [ ] CHK010 - 测试命令与验证会话的超时预算（10/20 分钟）是必须满足的规范还是设计常量；计时起点、重叠时的优先原因，以及超时后是否要求终止整个进程树并清理残留（尤其 Windows）是否明确？ [Ambiguity, Coverage, Spec §FR-017/020/021; plan §Technical Context; research R7]
- [ ] CHK011 - “验证只读”的要求是否明确了可检测范围：已跟踪/未跟踪/忽略文件、暂存区、HEAD/分支/重置、工作区外写入，以及“改后还原”不可检测这一限制是否被明确接受？ [Ambiguity, Assumption, Security, Spec §FR-016/§Assumptions; research R6]
- [ ] CHK012 - 验证会话改动或测试留下产物时，是否规定何时判失败、逐条 AC 如何呈现、哪些违规证据保留、哪些路径可删除，以及重试前恢复到什么基线而不丢失用户工作？ [Coverage, Recovery, Spec §FR-016/021; plan §3.4/3.6]
- [ ] CHK013 - 验证失败后的重试是否明确必须以新修复提交为前提？对于基础设施、超时或偶发测试失败，是否说明不能在同一提交重跑验证，以及如何与代码失败区分并可重新分析？ [Clarity, Coverage, Spec §US3 重试, §FR-004; plan §状态机]
- [ ] CHK014 - 插件重载、验证中断或旧修复/验证回调迟到时，规范是否要求旧代次的草稿、结论和写入一律失效，并给出确定终态/证据，而不是只依赖当前 `status` 检查？ [Consistency, Recovery, Spec §FR-004/021; data-model §4.3 不变量 7; plan §3.6]

## 发布门、代次与并发一致性

- [ ] CHK015 - `fixed` 且存在当前有效 `verification` 的记录到底能否发布？`data-model §4.1` 写“不允许发布”，`contracts/http-routes §5` 却写可在验证当前且 verdict 为 verified/partial 时显示发布；应以哪一个为准？ [Conflict, data-model §4.1; contracts/http-routes §5; Spec §FR-024]
- [ ] CHK016 - 部分验证的批准是一次性动作还是对该 `(analysisId, fixCommit)` 持续有效？`plan §状态机` 说发布失败重试“仍需 confirm:true”，而 `publishGate` 又接受已保存的匹配 `publishApproval`，两者是否冲突，自动工具可否借此重试？ [Conflict, Spec §FR-023; plan §状态机/§3.7; contracts/http-routes §4]
- [ ] CHK017 - 自动发布已开始但尚未落地 `pr_ready` 时，是否仍允许重新分析或其他会替换 pipeline、重置 worktree 的动作？并发互斥、代次校验和远端已发生副作用的归属是否定义？ [Gap, Conflict, Spec §FR-004/022; plan §状态机重分析; data-model §4.2]
- [ ] CHK018 - 远端已推送或 PR 已创建、但插件在写入 `pr_ready` 前崩溃/重载时，规范是否规定重试如何识别并复用既有分支/PR、避免重复发布，并最终给出 issue 状态与可核对证据？ [Gap, Recovery, Spec §FR-022/023/026, SC-002; contracts/http-routes §4]
- [ ] CHK019 - 同一 `fixCommit`“最多一个验证会话”是否对所有触发源（修复收尾自动触发、重复请求、重试、启动恢复）定义了唯一获胜者和可观察计数方式？仅检查/设置 `status` 与内存集合是否足以作为规范保证？ [Measurability, Gap, Spec §FR-022, SC-004; data-model §4.3 不变量 6]
- [ ] CHK020 - 已有 PR/compare 链接的幂等早退是否列明了精确字段组合（`prNumber && prUrl`、`pr_ready && prUrl && prMode!=='api'` 等）、是否只返回旧链接而不新建或改写，以及如何确认它属于当前仓库和分支？缺少 URL 或 PR 号的一半字段时如何处理？ [Ambiguity, Coverage, Spec §US1-5/FR-024; contracts/http-routes §4; data-model §6]
- [ ] CHK021 - 发布门是否重新核对证据不变量（每条 AC 为 `pass`、`testRun.commit===fixCommit` 且测试通过、无未验证项），还是只信任存储的 `verdict`？对于旧版、损坏或被篡改的 `verification` 如何 fail closed？ [Consistency, Security, Spec §FR-019/024; data-model §3.7]

## 只读、独立性与权限边界

- [ ] CHK022 - “独立验证会话”的可观察判据是否明确：在修复会话结束后新建、与修复/分析会话 ID 和上下文均不同、不是复用的同一 agent？要求中是否规定把这一差异持久化以便审计？ [Clarity, Measurability, Spec §FR-015/§Assumptions; plan §3.5; data-model §2.5]
- [ ] CHK023 - `exec.agent.id` 能唯一、稳定标识验证会话并等于 spawn 记录的 `verifyAgentId` 目前只是待实测假设；规范是否明确该假设失败时必须 fail closed，且在真实 DSH 实测前不得宣称已验证？ [Assumption, Spec §FR-028; research §待实测确认 1; quickstart §3.3]
- [ ] CHK024 - 分析/修复阶段报告是否也必须仅由绑定会话写入？`report`/`fix_report` 在 agentId 未记录时仍接受普通调用的兼容回退，是否与 FR-028 的最小权限意图及代次约束一致，还是应关闭该回退？ [Gap, Security, Spec §FR-028; contracts/pipeline-tool §2; plan §3.2]
- [ ] CHK025 - 验证者本身被仓库、issue 或 diff 中不可信内容提示注入时，规范依赖哪些控制阻止其伪造 `pass` 证据？插件计算总 verdict 只能约束算术，是否仍把验证者的主观判断当作可信事实，这一信任假设在哪里声明？ [Assumption, Security, Spec §FR-015/028/§Assumptions; research R5/R13]
- [ ] CHK026 - `testCommand` 虽视为管理员可信，但会执行目标仓库可控的测试脚本；规范是否限制修复改 `package.json` scripts、测试框架配置、测试文件或测试辅助代码来弱化检查，并规定如何审查这种“测试通过”？ [Gap, Security, Spec §FR-012/017/019; plan §3.10]
- [ ] CHK027 - 谁有权确认部分验证、谁的行为算接受待确认问题？除了宿主登录外是否需要角色限制，是否应持久化操作者及对应的 `analysisId/fixCommit` 以便审计？ [Gap, Security, Spec §FR-006/023; data-model §2.6]
- [ ] CHK028 - 测试输出、验证证据和模型文本进入问题库、面板或 PR 前的敏感信息边界是否定义：只擦除已知配置 secret 足够吗？未知 token、环境变量、仓库私有信息如何防止落库或外泄，上限/截断与保留期限是否明确？ [Gap, Security, Spec §Assumptions; plan Constitution G-IV-1; research R7; contracts/pr-body §2.10]

## 旧数据与向后兼容

- [ ] CHK029 - 兼容矩阵是否穷尽与门禁有关的旧记录组合：旧 `analyzed`/`fix_failed`、`fixed`（有无 spec/plan、有无 verification）、`pr_ready`（有无 URL/PR 号）及只有 `prUrl` 的状态？每个组合的展示、允许动作和发布结果是否都能唯一判定？ [Coverage, Consistency, Spec §US1-4/5, §US3-10, SC-005; data-model §6]
- [ ] CHK030 - 对未发布但有本地 `fixBranch` 的旧 `fixed`/失败记录重新分析会重置 worktree、删除本地修复分支；这与 US1-5“不破坏已有分支”的边界是否一致，是否需要保留分支或用户显式确认，丢弃的本地提交是否留痕？ [Conflict, Gap, Spec §US1-5; plan §2 重分析; research R11]
- [ ] CHK031 - FR-007“保留原有分析摘要、相关文件与复现/验证步骤”是否只保证当前代次？重新分析会整条替换 pipeline；旧规格、旧修复/验证证据保留还是清除、如何向用户说明，是否与 US1-2/US1-5 的保留承诺一致？ [Ambiguity, Consistency, Spec §FR-007, §US1-2/5; data-model §4.2]
- [ ] CHK032 - 客户端 `panelActions` 复制的 `verificationIsCurrent`/门禁判断与 Host `publishGate`/`canStartFix` 是否定义了单一事实来源或一致性判据？旧记录缺字段时，两边是否一致地 fail closed，避免按钮可用但服务端拒绝或反之？ [Consistency, Coverage, contracts/http-routes §5; plan §4; data-model §6]

## 离线与真机验证覆盖

- [ ] CHK033 - SC-006 的每项离线覆盖是否有强制、可定位的测试层归属？目前 plan §6 主要保证纯函数、runner、view 与有限 smoke，而 quickstart 对分析收尾无报告、无改动、工作区改动、会话超时、重载恢复、重复触发、发布失败重试等仍写“集成 harness（若…）”或“可选”——是否接受这些只能手工验证？ [Coverage, Conflict, Spec SC-006; plan §6; quickstart §2]
- [ ] CHK034 - 无法离线证明的假设是否各有明确的真机/手工验收项、通过标准和证据：真实 DSH 的 agent 身份、独立会话、工具参数形状、真实 git 快照/恢复、Windows 进程终止、真实推送/PR/重试、面板展示？未执行前如何记录为“未验证”及后续方法？ [Coverage, Traceability, Spec SC-006/§Assumptions; research §待实测; quickstart §3]
- [ ] CHK035 - 规范是否要求每个“已验证”结论由实际运行或真实页面观察支撑，禁止用离线替身结果替代真实 DSH/平台结论，并在 STATUS/PR 中逐项记录命令、结果、未验证原因？ [Traceability, Coverage, Constitution III; plan G-III-1/2; quickstart §3.4]
- [ ] CHK036 - 真机验证是否覆盖并规定可核对的远端副作用：验证失败或部分验证未确认时远端无新分支或 PR，旧 PR/分支不被改写，重复发布不新增 PR，失败重试后状态/链接正确？测试账号/仓库与清理边界是否明确？ [Coverage, Spec SC-002, §US1-5; quickstart §3.2]
- [ ] CHK037 - 因验证/发布门而新增的对外行为规则（超时常量、只清理本次新增未跟踪文件、必须新提交重试、审批持久化、publish 内存去重）是否都能追溯回某条 FR/SC，或明确标为设计决定接受评审，而非在 plan/data-model 中静默扩权？ [Traceability, Consistency, Spec §FR/SC; plan/data-model]

## Notes

- 只有在评审核对相关需求与契约后，才把对应项标为 `[x]`；未满足或有歧义的项保持 `[ ]` 并记录评审意见。
- `[x]` 代表需求质量判据通过评审，不代表对应实现已经完成或已经验证。
- `/speckit-implement` 读取本清单的勾选状态作为门禁，但不得修改这些标记。
- `checklists/requirements.md` 是 `/speckit-specify` 与 `/speckit-clarify` 维护的内置规格质量清单，与本自定义清单生命周期不同，不应被覆盖或合并。
- 建议先在评审记录中明确处理 CHK002–006、CHK015–023、CHK033–036 所揭示的阻塞项，再进入任务拆分或实现。
