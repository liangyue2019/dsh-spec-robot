# Tasks: 022 结构化方案审阅与确认
## Phase 1 Setup
- [X] T001 核对 specs/022-structured-plan-review/spec.md、data-model.md 与接口契约的单项目、联合及旧版兼容规则
## Phase 2 Foundation
- [X] T002 [P] 在 test/pipeline-view.mjs 为 review/options/推荐索引/轮次绑定、旧结构回退和非法结构编写失败用例
- [X] T003 在 src/client/types.ts 增加数据模型中的 Review、DecisionAnswer 类型，并在 test/pipeline-view.mjs 核验边界
- [X] T004 在 src/client/pipelineView.ts 实现旧字段投影、审阅模型规范化和单项目/联合用户答案序列化与轮次校验
## Phase 3 User Story 1 - 统一业务审阅 (P1)
- Independent Test：临时单项目和联合方案展示七类业务审阅内容；技术与执行环境信息默认折叠，局部面板明确完整项目范围。
- [X] T005 [P] [US1] 在 test/pipeline-view.mjs 覆盖 review 缺字段、单联合投影和过期项目范围
- [X] T006 [US1] 在 src/client/Review.tsx 用统一审阅模型展示业务区和默认折叠技术/环境详情，同时支持旧 openQuestions/assumptions 回退
- [X] T007 [US1] 在 src/client/JointPanel.tsx 接入同一审阅模型，确保完整项目名单、责任和跨项目验收始终明确
## Phase 4 User Story 2 - 逐题回答与安全执行 (P1)
- Independent Test：至少三个待决事项依次选择推荐、其他选项和自定义后，按问题 ID 传给修复 Agent；缺答不启动修复，但可带部分答复重新分析；非法选项、超长内容或旧轮次请求零执行。
- [X] T008 [P] [US2] 在 test/pipeline-view.mjs 覆盖逐题答案映射、漏答/越界/自定义/长度限制及旧轮失效
- [X] T009 [US2] 在 src/client/Review.tsx 为每个单项目决策提供独立选择/自定义值、推荐标记和必答校验，保留显式确认与补充分析分离
- [X] T010 [US2] 在 src/client/JointPanel.tsx 增加联合逐题决策输入、补充说明和完整范围确认，绑定当前 runId
- [X] T011 [US2] 在 index.js 校验单项目 analysisId、问题状态及全部输入，生成有界确定性答案并写入当前 pipeline.reviewAnswers/clarification
- [X] T012 [US2] 在 joint.js 校验当前 runId、问题集及决策后写入 joint.reviewAnswers/answer，并在 jointModel.js 安全投影给修复协调提示
## Phase 5 User Story 3 - 兼容旧方案与重置指定问题 (P1)
- Independent Test：旧记录保持可审阅且无伪造推荐；模拟 #13 重置备份可解码，只清该问题当前执行轮次，原文、归属、顺序和分工保持一致；活动/并发情况零覆盖。
- [X] T013 [P] [US3] 在 test/smoke.mjs 覆盖旧字段回退、精确轮次/任务集合、备份失败、活动会话及 CAS 并发保护
- [X] T014 [US3] 在 src/client/pipelineView.ts 和 src/client/Review.tsx 兼容缺少 review 的单项目记录，保持原确认动作和旧 assumptions 提示
- [X] T015 [US3] 在 joint.js 与 src/client/JointPanel.tsx 兼容旧联合 summary/contract/questions，缺少结构化字段时不显示伪造决策或答案
- [X] T016 [US3] 在 test/smoke.mjs 和一次性本机执行路径安全重置 #13：只在审计备份成功、指定轮次及双任务未活动时移除该问题 pipeline/joint，不启动会话、不改变其他记录
## Phase 6 Polish
- [X] T017 执行 UX 独立评审与 pnpm test、pnpm typecheck、pnpm build，更新 README.md、docs/STATUS.md、dist/client.js 并按 quickstart.md 记录实测边界
## Dependencies & Execution Order
T001 → T002 → T003 → T004 → US1 → US2 → US3 → T017。UI 的单项目和联合部分可在 T004 契约冻结后并行开发；Host 与联合执行写入按同一 JSON 问题库的并发约束串行验证。MVP 优先完成 US1 展示和 US2 的单项目逐题确认，再扩展联合答复与 #13 重置。
