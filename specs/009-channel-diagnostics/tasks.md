# Tasks: 009 渠道诊断
## Phase 1 Setup
- [X] T001 核查 package.json、index.js 既有工具与测试
## Phase 2 Foundation
- [X] T002 确认 contracts/diagnostics.md 的固定字段与回调
## Phase 3 US1 MVP：回调与过滤可区分
- [X] T003 [P] [US1] feishu.js、feishuMessage.js、wecom.js 和 test/feishu.mjs、test/wecom.mjs 验证解析前计数及过滤
- [X] T004 [US1] index.js、channels.js、diagnostics.js 覆盖 QQ 与公共策略去重，依 data-model.md Row.platform 隔离
## Phase 4 US2：处理结果及安全错误
- [X] T005 [US2] index.js、diagnostics.js、test/smoke.mjs 验证处理、分类、回复及 data-model.md Row.lastCode
## Phase 5 US3：两端只读查询
- [X] T006 [P] [US3] src/client/IssuePanel.tsx、src/client/types.ts 和 test/pipeline-view.mjs 验证面板空态及展示
- [X] T007 [US3] index.js、test/smoke.mjs 验证工具与面板同源、脱敏和重置
## Phase 6 Polish
- [X] T008 package.json、dist/client.js、README.md、docs/STATUS.md 更新并跑三门
## Dependencies & Execution Order
T001 → T002 → (T003、T004 → T005 → T007、T006) → T008。
## Parallel examples & implementation strategy
US1 适配器与路由并行；US2 统计与 US3 客户端按契约并行；最后验证集成。
