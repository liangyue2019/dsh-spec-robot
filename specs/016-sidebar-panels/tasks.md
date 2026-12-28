# 016 Tasks
## Setup
- [X] T001 核对 src/client/index.tsx 插槽契约
## Foundation
- [X] T002 确认 contracts.md 视图与项目范围
## US1 菜单不切换、创建编辑删除
- [X] T003 [P] [US1] src/client/panelModel.ts 和 test/panels.mjs 校验 data-model.md Panel.id/title/pageTitle/icon/order/projectIds/includeUnassigned，持久化
- [X] T004 [P] [US1] src/client/PanelDialog.tsx 编辑、删除确认
- [X] T005 [US1] src/client/index.tsx 悬停、键盘与动态注册释放
## US2 多项目筛选不越界
- [X] T006 [P] [US2] src/client/IssuePanel.tsx 项目范围与标题
- [X] T007 [US2] test/panels.mjs 范围、清空和计数测试
## 验收
- [X] T008 README.md、docs/STATUS.md 更新，运行三门并重建 dist/client.js
## 顺序
基础→菜单 MVP→范围→验证。按契约并行实现对话框、模型及筛选。

## 图标扩展
- [X] T009 [US2] test/panels.mjs 验证空值、兼容、搜索和图标映射
- [X] T010 [US2] src/client/panelModel.ts、PanelDialog.tsx、index.tsx 接入分类选择和侧栏展示
- [X] T011 验证三门并更新 README.md、docs/STATUS.md、dist/client.js

## 面板级项目管理
- [X] T012 [US2] test/panels.mjs 覆盖项目增删、空范围与隔离
- [X] T013 [US2] src/client/ProjectManager.tsx、IssuePanel.tsx、index.tsx 实现范围限定与本地更新
- [X] T014 执行三门并更新 README.md、docs/STATUS.md、dist/client.js
