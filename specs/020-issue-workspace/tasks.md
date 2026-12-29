# Tasks: 020 联合问题工作区
## Phase 1 Setup
- [X] T001 复核 specs/020-issue-workspace/spec.md 与 019 约束
## Phase 2 Foundation
- [X] T002 在 specs/020-issue-workspace/contracts/workspace.md 定义归属及清理边界
## Phase 3 US1 跨轮复用 (P1, MVP)
- [X] T003 [US1] 在 test/joint-runtime.mjs、test/smoke.mjs 复现重复登记，并验证同号异库隔离和中断重试
- [X] T004 [US1] 在 joint.js、jointRuntime.js 按 data-model.md 的 Issue.id、Joint.workspaceId、Joint.runId、Task.pipeline.worktree 跨轮复用、按问题命名及刷新合法目录
## Phase 4 US2 修复与验证 (P1)
- [X] T005 [US2] 在 joint.js、jointRuntime.js 按 data-model.md 的 Joint.sessions 区分轮次及阶段，修复结束后安全归集；在 test/joint-runtime.mjs 验证执行期权限不扩大及失败保护
## Phase 5 US3 指定历史归集 (P1)
- [X] T006 [US3] 按 specs/020-issue-workspace/contracts/workspace.md 先核对并保存 #12 归属清单，只对已核实的闲置会话归集，复查来源为空后仅移除冗余登记，核对重试与冲突保护
## Phase 6 Polish
- [X] T007 执行三门与只读审查，更新 README.md、docs/STATUS.md 和 specs/020-issue-workspace/quickstart.md 实测记录与限制
## Dependencies & Implementation Strategy
T001→T002→T003→T004→T005→T006→T007。先验证 US1 跨轮复用，再验证 US2 的执行权限，最后处理 US3 实际登记。US1、US2 的离线夹具预研可与 US3 的只读清点并行；同文件修改和真实迁移须串行。
