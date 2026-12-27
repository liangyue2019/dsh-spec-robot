# 013 Tasks
## Setup
- [X] T001 核对 channels.js 与平台消息
## Foundation
- [X] T002 固定 contracts.md 接口及向后兼容策略
## US1 双向多选保存一致
- [X] T003 [P] [US1] projects.js 实现 data-model.md board.botRoutes、BotRoute.projectIds、defaultProjectId、groups 及变更校验
- [X] T004 [P] [US1] src/client/ProjectManager.tsx、BotManager.tsx 和 ProjectEditor.tsx 共享路由配置
## US2 群范围、正文、默认顺序
- [X] T005 [P] [US2] channels.js、index.js 实现决策和待分配回执
- [X] T006 [P] [US2] test/smoke.mjs 验证路由优先级和兼容
## US3 待分配无任务且只分配一次
- [X] T007 [P] [US3] projects.js、index.js 处理 data-model.md Issue.projectId 与 Issue.routingReason 及派单保护
- [X] T008 [P] [US3] src/client/IssuePanel.tsx 筛选分配，test/pipeline-view.mjs 回归
## 验收
- [X] T009 README.md、docs/STATUS.md 与 dist/client.js 三门、审查、提交
## 依赖
基础→绑定 MVP→路由→分配→验收。三故事均可依契约并行开发 UI、模型及回归。
