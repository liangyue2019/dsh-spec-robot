# Tasks: 019 联合编排
## Phase 1 Setup
- [X] T001 核对 specs/019-joint-orchestration/spec.md 和宿主公开工作区契约
## Phase 2 Foundation
- [X] T002 确定 specs/019-joint-orchestration/data-model.md 及 contracts/joint.md 的身份和操作边界
- [X] T003 在 index.js 接入鉴权入口、轮次和会话门禁，依 data-model.md 的 Issue.joint、Joint.runId、Joint.status、Joint.phase、Joint.sessions、Joint.error 保留历史兼容
## Phase 3 US1 一次联合分析 P1 (MVP)
- [X] T004 [US1] 在 index.js 联合组织工作区与项目分析，按 data-model.md 的 Joint.summary、Joint.contract、Joint.questions 汇总结果；在 test/smoke.mjs 验证一次触发、两项目与错误身份拒绝
- [X] T005 [P] [US1] 在 src/client/types.ts 和 src/client/IssuePanel.tsx 展示整单入口、方案、阶段、补充和项目详情，验证局部视图能辨明范围
## Phase 4 US2 协同修复 P1
- [X] T006 [US2] 在 index.js 确认后创建新修复协调会话，依 data-model.md 的 Joint.batches 调度，验证并行、依赖、无效批次与失败阻断
- [X] T007 [P] [US2] 在 src/client/IssuePanel.tsx 实现当前轮次确认及权限提示，在 test/pipeline-view.mjs 等验证旧轮次与不可操作情形
## Phase 5 US3 联合验收 P1
- [X] T008 [US3] 在 index.js 按 data-model.md 的 Task.pipeline 汇聚独立验收与跨项目复核，拦截逐项目提前发布，验证完整通过、失败、部分验证与过期结果
- [X] T009 [P] [US3] 在 src/client/IssuePanel.tsx 展示联合结论、各仓结果和发布限制，验证单项目卡片不退化
## Phase 6 Polish
- [X] T010 执行回归、类型检查、构建、UX 评审，更新 README.md、docs/STATUS.md 和 dist/client.js；按 specs/019-joint-orchestration/quickstart.md 记录实机验收与限制
## Dependencies & Execution Order
T001 → T002 → T003 → US1 → US2 → US3 → T010。优先完成联合分析闭环，再开放确认与受控发布。
## Parallel Examples
US1 工作区与方案面板、US2 调度与确认提示、US3 验收门禁与结果视图可分文件并行，同文件改动协调后串行合入。
