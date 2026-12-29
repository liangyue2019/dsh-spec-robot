# Tasks: 017 多项目任务
## Phase 1 Setup
- [x] T001 建立 specs/017-multi-project-tasks/spec.md
## Phase 2 Foundation
- [x] T002 确定 contracts/actions.md 与 data-model.md
## Phase 3 智能分配 MVP
- [X] T003 [US1] channels.js、index.js 按 data-model.md Issue.tasks、Task.projectId、Task.assignment 实现多选，test/smoke.mjs 验证一回复及范围
## Phase 4 展示
- [X] T004 [P] [US2] src/client/IssuePanel.tsx、src/client/pipelineView.ts、test/panels.mjs 实现并验证单编号筛选操作
## Phase 5 隔离
- [X] T005 [US3] index.js 按 data-model.md Task.pipeline、Task.status、Task.updatedAt 实现会话写回、锁、恢复和工具；test/smoke.mjs 验证并发隔离
## Phase 6 Polish
- [X] T006 执行三门、审查并同步 dist/client.js、README.md、docs/STATUS.md
## Dependencies & Implementation Strategy
T001→T002→US1 路由 MVP，US2 可并行开发面板，US3 用独立模拟数据验证，与 US1 分区编辑，最后联测。
