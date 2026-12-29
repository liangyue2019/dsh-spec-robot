# Tasks: 多项目
## Setup
- [X] T001 核对 package.json 发布范围和测试入口
## Foundation
- [X] T002 确认 contracts/projects.md 与 index.js 注册点和 board 结构相容
## US1 管理：独立验证新建重名与归档恢复
- [X] T003 [US1] projects.js、index.js 实现 data-model.md board.projects 和鉴权变更
- [X] T004 [P] [US1] src/client 项目管理界面
## US2 收集：双机改绑不迁移历史
- [X] T005 [US2] index.js、projects.js 落实 data-model.md botProjects、issue.projectId 和流水线保护
- [X] T006 [P] [US2] src/client 绑定机器人
## US3 查找：组合筛选不相互重置
- [X] T007 [P] [US3] src/client/IssuePanel.tsx 展示、筛选、隐藏非默认项目执行入口
- [X] T008 [US3] index.js 问题列表工具展示项目
## Polish
- [X] T009 test/smoke.mjs 回归，运行三门，更新 dist/client.js、README.md 和 docs/STATUS.md
## 依赖及策略
准备→基础→管理 MVP→收集→筛选→验证。每个故事界面可依契约与 Host 并行。
