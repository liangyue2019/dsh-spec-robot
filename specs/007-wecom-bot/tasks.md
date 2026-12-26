# Tasks: 007 企业微信
## Phase 1 Setup
- [X] T001 安装并验证 package.json 和 pnpm-lock.yaml 的官方 SDK
## Phase 2 Foundation
- [X] T002 核对 contracts/wecom.md 及 index.js 的 006 路由和媒体边界
## Phase 3 US1 MVP：默认关闭、启用后状态可见
- [X] T003 [P] [US1] src/client/configModel.ts、src/client/IssuePanel.tsx 与 test/settings-model.mjs 实现配置和状态
- [X] T004 [US1] index.js、test/smoke.mjs 按 data-model.md Config.wecomEnabled、Config.wecomBotId、Config.wecomSecret、Config.wecomAllowedGroups、Config.wecomRespondToC2C 配置及脱敏
## Phase 4 US2：群聊私聊独立回复
- [X] T005 [P] [US2] wecom.js、test/wecom.mjs 按 data-model.md Message.platform、Message.eventId、Message.target 验证 SDK 生命周期、消息、策略和回复
- [X] T006 [US2] index.js、test/smoke.mjs 验证独立接入及重复投递
## Phase 5 US3：图片成功与失败
- [X] T007 [P] [US3] wecomMedia.js、test/wecom-media.mjs 按 data-model.md Message.attachments 限制下载及解密
- [X] T008 [US3] index.js、test/smoke.mjs 接入受控存储和失败提示
## Phase 6 Polish
- [X] T009 package.json 收录模块与测试，执行三门，重建 dist/client.js 并更新 README.md 和 docs/STATUS.md
## Dependencies & Execution Order
T001 → T002 → (T003、T004、T005、T007) → T006 → T008 → T009。
## Parallel examples & implementation strategy
先满足 US1，界面与配置并行；US2 SDK 和 US3 图片各自用替身验证，最后由 Host 联合验收。
