# 015 Tasks
## Setup
- [X] T001 检查 index.js 缓存和工作区布局
## Foundation
- [X] T002 确认 contracts.md 兼容约定
## US1 设置、回读及清空
- [X] T003 [P] [US1] projects.js 校验 data-model.md Project.autoFix.codePath，test/projects.mjs 验证
- [X] T004 [P] [US1] src/client/ProjectEditor.tsx、ProjectManager.tsx、types.ts 输入及展示
## US2 实际代码隔离
- [X] T005 [P] [US2] test/smoke.mjs 验证目录、旧任务与默认路径
- [X] T006 [US2] index.js 接入 data-model.md pipeline.projectConfig.codePath 并保护工作区
## Polish
- [X] T007 README.md、docs/STATUS.md 更新，运行三门并生成 dist/client.js
## 顺序
基础→设置 MVP→执行→验证。配置与界面、落盘测试与执行逻辑可并行。

## US1 目录浏览扩展
- [X] T008 [US1] test/settings-model.mjs 覆盖选择、取消、异常与双入口
- [X] T009 [US1] src/client/index.tsx、ProjectEditor.tsx 接入原生选择器，仅更新目标草稿
- [X] T010 [US1] 运行三门并更新 README.md、docs/STATUS.md 及 dist/client.js
