# Tasks: 018 需求归纳、职责匹配与重新识别
## Phase 1 Setup
- [X] T001 核对 specs/018-routing-diagnostics/spec.md 与 017 兼容要求
## Phase 2 Foundation
- [X] T002 确定 specs/018-routing-diagnostics/data-model.md 与 contracts/rematch.md 共享协议
## Phase 3 US1 职责识别 P1 (MVP)
- [X] T003 [US1] 在 index.js 归纳原文、标题、摘要、类型并判断职责，复用 channels.js 的范围和 017 校验，在 test/smoke.mjs 验证错字、新增需求及单/多分工
## Phase 4 US2 匹配诊断 P1
- [X] T004 [US2] 在 index.js 按 data-model.md 的 Issue.routingDiagnostic、Diagnostic.at、Diagnostic.elapsedMs、Diagnostic.attempted、Diagnostic.manual、Diagnostic.reason、Diagnostic.outcome、Diagnostic.candidates、Candidate.projectId、Candidate.name、Candidate.confidence、Candidate.assignment 生成最近安全诊断，在 test/smoke.mjs 验证匹配、低分、异常、直接与兜底
- [X] T005 [P] [US2] 在 src/client/types.ts 和 src/client/IssuePanel.tsx 展示诊断及旧记录无诊断状态，验证不虚构分数
## Phase 5 US3 历史重新识别 P1
- [X] T006 [US3] 在 index.js 实现鉴权 POST 与工具共享重试，按 data-model.md 的 Issue.status、Task.status、Issue.pipeline、Task.pipeline 防止覆盖，在 test/smoke.mjs 验证成功替换、失败保留、并发拒绝及零额外回复或代码任务
- [X] T007 [P] [US3] 在 src/client/IssuePanel.tsx 实现能力探测、整条问题重试与结果反馈，利用 test/pipeline-view.mjs 等验证旧版、忙碌及多任务限制
## Phase 6 Polish
- [X] T008 完成只读 UX 评审和三门，更新 README.md、docs/STATUS.md、dist/client.js，单列运行实例验证状态
## Dependencies & Execution Order
T001 → T002 → T003 → T004 → T006；客户端 T005 → T007 按契约独立进行，最终 T008。先交付 US1 的模型回归，再验证诊断和重试不影响既有分工。
## Parallel Examples
US1 输入验证可与客户端类型并行；US2 诊断持久化与渲染并行；US3 服务端并发用例与界面入口并行。相同文件串行编辑。
