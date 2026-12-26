# Tasks: 多机器人管理
## Phase 1: Setup
- [X] T001 核查 .gitignore 与 package.json 分发边界
## Phase 2: Foundation
- [X] T002 固定 contracts/http.md 字段并在 package.json 纳入模块及测试
## Phase 3: US1 管理 MVP（六台增删不干扰）
- [X] T003 [P] [US1] test/bots.mjs 先测旧配置、写入与脱敏
- [X] T004 [P] [US1] bots.js 管理与鉴权，遵循 data-model.md Bot.id、Bot.name、Bot.platform、Bot.accountId、Bot.secret、Bot.enabled、Bot.respondToC2C、Bot.allowedGroups
- [X] T005 [P] [US1] src/client/BotManager.tsx 列表、编辑、确认和设置入口
- [X] T006 [P] [US1] index.js 接入独立生命周期与热变更
## Phase 4: US2 诊断（同平台独立计数）
- [X] T007 [P] [US2] index.js、diagnostics.js 按实例上报并测试 test/smoke.mjs
- [X] T008 [P] [US2] src/client/IssuePanel.tsx 独立状态与 test/pipeline-view.mjs
## Phase 5: US3 隔离（同号原路回复）
- [X] T009 [P] [US3] test/smoke.mjs 双账号测试与 index.js 会话发送隔离、来源快照按 data-model.md Issue.botId、Issue.botName
- [X] T010 [P] [US3] src/client/IssuePanel.tsx 展示来源兼容旧记录
## Phase 6: Polish
- [X] T011 三门验证，生成 dist/client.js 并同步 README.md 和 docs/STATUS.md
## Dependencies & Execution Order
先契约，再管理 → 诊断 → 隔离 → 验收。每故事按前后端并行，测试先行。
## Implementation Strategy
先实现管理 MVP，再检查诊断与路由，最后联测。

## Phase 7: 来源筛选回归
- [X] T012 [US3] test/pipeline-view.mjs 覆盖空来源、改名、删除和状态联动；src/client/pipelineView.ts、src/client/IssuePanel.tsx 修正筛选和编号样式，重建验证。
- [X] T013 [US3] 按更新后的 FR-005 在 src/client/IssuePanel.tsx、src/client/pipelineView.ts 简化为三平台，更新 test/pipeline-view.mjs 并重建。
- [X] T014 [US2] test/smoke.mjs、test/pipeline-view.mjs 验证同平台各自诊断、摘要与去重；bots.js、index.js 提供诊断；src/client/BotManager.tsx 接管 src/client/IssuePanel.tsx 监控展示。
