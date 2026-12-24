# SDD 文档安全与完整性检查清单：目标仓库 Spec Kit 文档兼容

**Purpose**: 审阅 002 的“只读分析 → 用户点击修复 → 收尾校验与发布”要求是否安全、完整、一致；评审需求质量，不验证实现。
**Created**: 2026-12-24
**Feature**: [spec.md](../spec.md)
**Review Depth / Audience**: Standard / PR 评审者，任务生成与实现前使用。

**Note**: 本清单由 `/speckit-checklist` 按用户指定的 SDD 文档兼容焦点生成。
**Review Ownership**: 本清单是评审者所有的需求质量审查产物。
**Marker Semantics**: `[x]` 仅表示评审者已判定该需求质量准则满足，不表示实现已完成。

## 1. 只读边界与写入授权

- [ ] CHK001 FR-002/FR-007 的“分析不得写入”，与 Plan D2 的 report 后 `reset --hard`、清理未跟踪文件之间，是否明确了允许的补救写入例外，且只触及本次分析造成、确属插件所有的改动？[Conflict, Spec §FR-002/§FR-007; Plan §D2]
- [ ] CHK002 只读是否在 report 接受、会话 idle/结束后、以及点击修复前均有定义；若 report 后分析会话仍可写文件，以哪一时点作为“分析完成”和门禁？[Gap, Spec §FR-002/§SC-001; Plan §D2]
- [ ] CHK003 只读证据是“HEAD 不变且工作区完全干净”，还是仅禁止代码、`.specify/`、`specs/` 路径变化；忽略文件、构建产物和其他未跟踪文件如何处理？[Ambiguity, Spec §FR-002; Plan §D2]
- [ ] CHK004 除用户点击修复外，失败恢复、后台重试、验证、发布以及验证失败后再次修复，哪些动作可写或不写 SDD 文档，是否逐项规定？[Completeness, Spec §FR-007/§FR-014; Data §4]
- [ ] CHK005 允许多次修复提交时，“代码/文档同一次修复提交”指累计相对于 base 的 diff 还是最终提交的 diff；重试延续上一提交时如何仍满足？[Ambiguity, Spec §US2-1/§SC-002; Plan §D6]

## 2. 模式语义与代次

- [ ] CHK006 配置、持久化与界面中的模式取值是 `auto|off|on` 还是 `autodetect/off/force`；规范是否给出唯一映射并消除 FR-017 与其他章节的命名差异？[Conflict, Spec §FR-001/§FR-017; Contract §C1]
- [ ] CHK007 `auto`/`on` 判断 `.specify/` 存在时，以基准提交的树还是实时 worktree 文件系统为准；是否限定为目录，并规定被忽略/未跟踪项、普通文件或符号链接的情形？[Ambiguity, Spec §FR-001; Plan §D1; Contract §C1]
- [ ] CHK008 分析后切换 `sddMode` 是立即作用于已有分析，还是只影响下一次分析；这与 FR-017 的 volatile 即时生效如何统一？[Conflict, Spec §FR-016/§FR-017; Plan §D1]
- [ ] CHK009 SDD 关闭或无 `.specify/` 时“行为与 001 一致”是否允许所有新报告仍强制 `brief` 并改变工具 schema；若是，是否明确只承诺不读写 SDD 而非接口不变？[Conflict, Spec §US1-4/§FR-019 vs §FR-003; Research §R1]
- [ ] CHK010 `off`（及 auto 未检测到）下“不读取、不要求” `.specify/`/`specs/` 的边界，是否覆盖检测、提示词组装、验证与 PR 展示；必须提交空 `featurePaths` 是否构成“要求 SDD 文档”？[Clarity, Spec §FR-005; Plan §D2/§D5]
- [ ] CHK011 重新分析、基准变化、发布后，brief/sdd/sddFix/sddChanges 的失效与保留分别是什么；发布后的历史展示与“不得复用旧路径/结果”的界限是否明确？[Clarity, Spec §FR-016; Data §4]

## 3. Feature 目标、路径与重试

- [ ] CHK012 `modify` 的路径也必须符合 `specs/<3+位数字>-<slug>` 是否覆盖真实 Spec Kit 已有 feature 的命名；对格式不符但确有 `spec.md` 的存量 feature，是明确不支持、提供迁移还是另有兼容规则？[Gap, Spec §FR-004; Plan §D3]
- [ ] CHK013 ≤8 个目标、slug≤60、总长≤120、仅小写 ASCII、`candidates`≤5 与大小写不敏感去重是产品约束还是设计自行加严；应写入规范还是放宽到 spec 明示的路径约束？[Ambiguity, Spec §FR-004; Plan §D3; Data §2]
- [ ] CHK014 `modify`/`create` 的存在性判据是否明确区分 base 树与当前 HEAD、目录/文件/`spec.md`/空文档；已有目录但缺 `spec.md`、路径是普通文件、`spec.md` 为空各应如何处理？[Clarity, Spec §FR-004/§FR-009/§FR-010; Data §2]
- [ ] CHK015 `sddFix` 记录“此前尝试授权过此目标”并不证明 `create` 目录由上次失败创建；是否定义外部/并发创建同名目录与插件自建目录的区分、授权有效期与撤销条件？[Gap, Spec §FR-011; Plan §D4]
- [ ] CHK016 重试授权覆盖哪些失败状态（违规 reset、缺 fix_report 保留提交、验证失败、已修复）以及脏/部分/未跟踪目录；上一轮提交历史是否可继续作为重试基线？[Coverage, Spec §FR-011; Data §3.1/§4]
- [ ] CHK017 多个目标中任一非法或出现受保护改动时，“整次失败、不部分写入”是否也约束分支、临时提交、未跟踪文件和 reset 等副作用，而不只约束最终工作树内容？[Clarity, Spec §Edge Cases; Plan §D4/§D6]

## 4. 受保护路径与历史保留

- [ ] CHK018 受保护的 `checklists/**` 是仓库任意位置还是仅目标 feature 下；目标外 checklist、`specs/` 根文件与其他 feature 的改动，是否都优先于 `changeScope` 归为失败而非普通偏差？[Conflict/Gap, Spec §FR-013; Plan §D6; Contract §C4]
- [ ] CHK019 规范允许 feature 下“非 checklist 相关文档”，Plan 却只允许 `.md` 并拒绝任何 `checklist*` 文件名；非 Markdown 支持文档与仅因命名含 checklist 的普通文档是否应明确排除？[Ambiguity, Spec §FR-013; Plan §D5/§D6]
- [ ] CHK020 “不得删除既有历史内容”与 spec/plan 必须更新、改写行为及验收标准如何兼容；仅保留 Markdown 标题、允许改删正文是否足以满足，还是过严或过松？[Conflict, Spec §FR-009/§FR-013; Plan §D6]
- [ ] CHK021 要求是“更新每个目标的 spec/plan/tasks”，但 Plan 的必需校验只查 HEAD 存在；是否要求三份文档实际变更、非空，并让 `sddChanges.features[].files` 与发布门证明它，而非只证明文件仍在？[Gap, Spec §FR-009/§FR-014/§SC-002; Plan §D6/§D7]
- [ ] CHK022 重命名、大小写变更、删除后重建、仅修改空白或历史段落如何处理；路径比较是否明确大小写敏感、规范化与删除加新增（`--no-renames`）的判定？[Edge Case, Spec §FR-013/§Edge Cases; Plan §D6]

## 5. 收尾校验与发布

- [ ] CHK023 规范对违规写的是“失败/偏差”，Plan 将所有 SDD 违规定为 `fix_failed`；哪些情形必须硬阻断、哪些可为偏差且不阻断，是否有逐条分类？[Ambiguity, Spec §FR-014; Plan §D6]
- [ ] CHK024 发布门对 `sddChanges` 的“匹配”是否覆盖目标顺序与重复、`files` 为空、缺少三份必需文档、额外文件或 feature；仅要求 `features.length>0` 且 path/action 匹配是否足够？[Gap, Spec §FR-014/§FR-015; Plan §D7; Contract §C6]
- [ ] CHK025 已发布或已有 PR 链接的幂等早退是否同样豁免新格式记录；当 `sdd.enabled=true` 但 `sddChanges` 缺失或失配时，旧结果保护与新发布门谁优先？[Conflict, Spec §FR-014/§FR-018; Plan §D7; Contract §C6]
- [ ] CHK026 发布门凭什么证明“本次修复后的文档仍完整且无越权”：仅信任持久化 `sddChanges` 与 `fixCommit`，还是在发布时核对实际提交及文档；验证后到发布前的外部变化如何定义？[Ambiguity, Spec §FR-014/§FR-015; Research §R8]
- [ ] CHK027 PR/记录展示的是完整文件清单还是允许截断；动作、顺序、空文件列表、无 SDD 时省略整节，以及不可信文档元数据或密钥的脱敏约束是否一致？[Consistency, Spec §FR-015; Contract §C7]

## 6. 展示、兼容与旧记录

- [ ] CHK028 面板是否规定三项简述默认可见且不因折叠或截断丢失；候选仅展示不授权、违规原因可读、旧记录不出现新 SDD 行，是否写入验收？[Clarity, Spec §FR-006/§FR-013; Contract §C8]
- [ ] CHK029 旧 001 记录哪些操作仍可用（展示、旧 verified/verify_partial 发布、PR 幂等、旧 fixed）与哪些必须拒绝（重新分析前修复），是否有完整的状态与操作矩阵？[Completeness, Spec §FR-018; Contract §C9]
- [ ] CHK030 新报告要求 `brief`，但旧 001 记录可读且无需迁移；对只读历史、重新分析记录与已发布记录，`brief`/`sdd` 缺失是旧记录信号还是错误状态，是否有版本判据而非仅凭字段缺省？[Ambiguity, Spec §FR-018; Research §R1]
- [ ] CHK031 无 SDD 或 `off` 时，PR 不显示 SDD 小节、面板不显示 feature 行、验证与修复提示不要求文档；这一“无 SDD 展示”是否与仍显示 brief 的分析结果和方向明确区分？[Consistency, Spec §US1-4/§FR-005/§FR-015; Contract §C8]

## 7. 验证、夹具与真实环境

- [ ] CHK032 离线验收是否逐项定义可观察断言，尤其“只读、未创建修复会话/分支/提交、整次不部分写入、off 不读取”等负向要求，而非只断言成功路径或最终页面？[Measurability, Spec §SC-001/§SC-003/§SC-005; Plan §Test Strategy]
- [ ] CHK033 夹具是否明确覆盖真实目标仓库的 `.specify/{memory,templates,scripts,workflows}`、既有 feature 的多种形态及缺 plan/tasks 情形、001 旧记录；更新既有 smoke 夹具时如何保证原有 001 断言不被弱化？[Completeness/Assumption, Spec §SC-005; Plan §Test Strategy]
- [ ] CHK034 真实目标仓库当前 tag 未包含 `.specify/`/`specs/`；需求是否规定测试 tag 刷新负责人、时机和完成判据，以及真实环境验证是合并前必过还是可明确记为“未验证”的后续项？[Gap, Spec §Assumptions; Quickstart §0/§3]

## 8. 安全与非功能边界

- [ ] CHK035 仓库内的 constitution、templates、specs 与源码被视为不可信数据时，是否规定其提示词资料定位、不得执行目标脚本、不得因其中指令扩大授权路径或读取凭据？[Clarity/Security, Spec §FR-012; Plan §D5]
- [ ] CHK036 不新增运行时依赖、路由与鉴权、构建守卫、React external 的约束是否进入验收（含旧 001 流程不回归），而不是只列在计划约束中？[Completeness, Spec §FR-019/§FR-020; Constitution §I/§II]

## Notes

- 评审者仅在确认需求质量准则已满足后勾选 `[x]`；未勾选表示需澄清、修正或评审，不表示实现未完成。
- `/speckit-implement` 只读取勾选状态作为门，不得修改标记。
- `checklists/requirements.md` 是由 `/speckit-specify` 与 `/speckit-clarify` 维护的另一份内置清单，不在本清单的所有权范围内。
- 依据：`spec.md`、`plan.md`、`research.md`、`data-model.md`、`contracts/sdd-contract.md`、`quickstart.md` 与 `.specify/memory/constitution.md`；文中 `§` 为这些文档的章节引用。
- 审查焦点：只读与唯一写入授权、模式与代次、feature 路径与重试、受保护文件与历史、发布门、面板/PR、001 兼容、测试与真实 tag 证据。
