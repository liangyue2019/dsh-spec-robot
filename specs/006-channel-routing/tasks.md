# Tasks: 006 多渠道
## Phase 1 Setup
- [X] T001 核查 package.json 发布清单与现有 test/smoke.mjs 基线
## Phase 2 Foundation
- [X] T002 确认 contracts/channel.md 适配器与 data-model.md 来源字段契约
## Phase 3 US1 MVP：旧配置可用、关闭仍读库
- [X] T003 [US1] index.js、test/smoke.mjs 解耦凭据和公共注册，验证状态与禁止发送
- [X] T004 [P] [US1] src/client/configModel.ts、test/settings-model.mjs 增加 QQ 开关和重载说明
## Phase 4 US2：双渠道独立收发
- [X] T005 [P] [US2] channels.js、test/channels.mjs 按 data-model.md 渠道.platform、渠道.accountId、消息.kind、消息.target、消息.eventId 隔离生命周期、策略、队列及去重
- [X] T006 [US2] index.js、package.json、test/smoke.mjs 打包并绑定适配器、媒体和会话，按 data-model.md 问题.platform、问题.accountId、问题.conversation 登记，验证双端结果
## Phase 5 US3：混合来源组合筛选
- [X] T007 [P] [US3] src/client/IssuePanel.tsx、src/client/types.ts 和 test/ 客户端模型测试覆盖标签、旧记录和筛选
## Phase 6 Polish
- [X] T008 运行三门重建 dist/client.js，更新 README.md 和 docs/STATUS.md，明确实机验证边界
## Dependencies & Execution Order
T001 → T002 → (T003 → T006, T004 → T007, T005 → T006) → T008。
## Parallel examples & implementation strategy
先满足 US1，配置与 Host 并行；US2 路由与 US1 开关并行；US3 用夹具与 Host 集成并行，最后合验。
