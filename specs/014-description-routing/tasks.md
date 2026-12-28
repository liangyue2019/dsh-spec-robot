# Tasks: 项目说明
## Setup
- [X] T001 确认 index.js 模型、路由与仓库边界
## Foundation
- [X] T002 固定 contracts.md 及 data-model.md 的响应和降级约定
## US1 生成草稿，取消不写库
- [X] T003 [P] [US1] readme.js 与 test/readme.mjs 受限读取 Git 基线文档
- [X] T004 [P] [US1] src/client/ProjectEditor.tsx 草稿、确认、失败与过期保护
- [X] T005 [US1] index.js 鉴权生成，落实 data-model.md Project.description
## US2 明确规则不覆盖，歧义安全降级
- [X] T006 [US2] channels.js、index.js 实现 data-model.md Issue.routingSource 与置信度校验
- [X] T007 [P] [US2] src/client/IssuePanel.tsx 展示智能归属及路由提示
- [X] T008 [P] [US2] test/smoke.mjs 集成覆盖两个流程与异常
## 验收
- [X] T009 README.md、docs/STATUS.md 记录质量门，更新 dist/client.js
## 顺序
基础 → 草稿生成 MVP → 路由 → 复核；两故事界面、读取及模拟测试按契约并行。
