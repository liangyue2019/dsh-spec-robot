# Tasks: 多项目联调
## Phase 1 Setup
- [x] T001 审阅 specs/025-joint-environment/spec.md；核对并备份重置运行库 issues.json 的 #14。
## Phase 2 Foundational
- [x] T002 审核 specs/025-joint-environment/contracts/integration.md 及 testCommand.js 执行边界。
## Phase 3 US1 一次确认（独立测试：新单不可绕行，历史保留）
- [x] T003 [P] [US1] test/smoke.mjs 和 test/pipeline-view.mjs 覆盖新单旧入口与筛选。
- [x] T004 [US1] index.js、joint.js、src/client/pipelineView.ts 和 JointPanel.tsx 统一入口；按 data-model.md 的 priorClarifications 在 jointModel.js 恢复答复。
## Phase 4 US2 环境发现（独立测试：无 SDD、缺失、可疑文件）
- [x] T005 [P] [US2] environment.js 和 test/joint-environment.mjs 覆盖 data-model.md 的 pipeline.environment 安全发现。
- [x] T006 [US2] index.js、jointModel.js 各阶段提供受控摘要，校准自动化与人工边界。
## Phase 5 US3 联合验收（独立测试：全员通过、错误回执、过期发布）
- [x] T007 [P] [US3] projects.js、src/client/ProjectEditor.tsx 配置 data-model.md 的 jointTestCommand；JointPanel.tsx 展示缺口和证据。
- [x] T008 [P] [US3] jointTest.js、testCommand.js 及 test/joint-test.mjs 执行一次清单联调，校验每项回执。
- [x] T009 [US3] joint.js、index.js 绑定 data-model.md 的 joint.requiresIntegration、joint.integration，独立验收与发布复核，补 test/smoke.mjs。
## Phase 6 Polish
- [x] T010 审查差异，执行质量门，重建 dist/client.js，更新 README.md 和 docs/STATUS.md。
## Dependencies & Execution Order / Implementation Strategy
T001→T002；先 US1 再集成 US2、US3，最后 T010。并行示例：US1 视图与后端回归；US2 发现模块与提示；US3 配置与执行器。
