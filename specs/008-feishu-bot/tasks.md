# Tasks: 008 飞书
## Phase 1 Setup
- [X] T001 安装并验证 package.json 和 pnpm-lock.yaml 的官方 SDK
## Phase 2 Foundation
- [X] T002 核对 contracts/feishu.md 及 index.js 的 006 路由和媒体边界
## Phase 3 US1 MVP：默认关闭、启用后可诊断
- [X] T003 [P] [US1] src/client/configModel.ts、src/client/IssuePanel.tsx 与 test/settings-model.mjs 实现设置与状态
- [X] T004 [US1] index.js、test/smoke.mjs 按 data-model.md Config.feishuEnabled、Config.feishuAppId、Config.feishuAppSecret、Config.feishuAllowedGroups、Config.feishuRespondToC2C 配置及脱敏
## Phase 4 US2：提及识别、私聊和快速确认
- [X] T005 [P] [US2] feishuMessage.js、test/feishu-message.mjs 按 data-model.md Message.eventId、Message.target 校验用户、提及与正文
- [X] T006 [P] [US2] feishu.js、test/feishu.mjs 按 data-model.md Message.platform 管理连接、快速确认、原路回复和策略
## Phase 5 US3：图片预览及降级
- [X] T007 [US3] feishuMessage.js、test/feishu-message.mjs 按 data-model.md Message.attachments 限制图片下载
- [X] T008 [US3] index.js、test/smoke.mjs 验证独立接入、图片保存与失败提示
## Phase 6 Polish
- [X] T009 package.json 收录模块与测试，执行三门，重建 dist/client.js 并更新 README.md 和 docs/STATUS.md
## Dependencies & Execution Order
T001 → T002 → (T003、T004、T005 → T007、T006) → T008 → T009。
## Parallel examples & implementation strategy
先满足 US1，界面与配置并行；US2 消息与连接按契约并行，US3 下载与 Host 夹具并行，最后合验。
