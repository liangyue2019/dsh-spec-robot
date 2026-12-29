# Tasks: 021 单仓归集与分析纠偏
## Phase 1 Setup
- [X] T001 核对 specs/021-analysis-routing/spec.md 和 019、020 兼容要求
## Phase 2 Foundation
- [X] T002 在 specs/021-analysis-routing/contracts/analysis.md 确定候选、分工及执行权限边界
## Phase 3 US1 单目录会话归集 (P1, MVP)
- [X] T003 [US1] 在 test/smoke.mjs 验证单仓修复、验证会话缺失及冲突保护
- [X] T004 [US1] 在 index.js 接入三阶段共同的单目录归集逻辑，按 data-model.md 的 Pipeline.worktree 校验范围，保证不扩权
## Phase 4 US2 分析纠偏 (P1)
- [X] T005 [US2] 在 test/smoke.mjs 验证原项目、双仓联动、低分与空结果、越界与过期报告
- [X] T006 [US2] 在 index.js 校验报告、会话与候选，按 data-model.md 的 Issue.projectId、Issue.tasks、Issue.correction、Pipeline.correction 写回并衔接 joint.js 联合分析，不允许不完整修复
- [X] T007 [P] [US2] 在 src/client/IssuePanel.tsx、src/client/pipelineView.ts 展示状态和纠偏原因，test/pipeline-view.mjs 验证操作门禁
## Phase 5 US3 重置 #13 (P1)
- [X] T008 [US3] 按 specs/021-analysis-routing/quickstart.md 备份、核实闲置与归集、重置 #13，核对保留项且不重跑
## Phase 6 Polish
- [X] T009 完成三门及评审，更新 README.md、docs/STATUS.md、dist/client.js，分列实际与离线验收
## Dependencies & Implementation Strategy
T001→T002→T003→T004→T005→T006；T007 可按契约并行。US1 首先验证归集，US2 再测联合交接和失败保护；US3 只读清点可提前，实际重置须确认无活动和备份完成。最终 T009。
