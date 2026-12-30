# Tasks: 项目独占根目录

## Phase 1: Setup
- [X] T001 核对 `index.js` 中 Git 缓存、分析、环境咨询入口和 `projects.js` 的策略快照边界。

## Phase 2: Foundational
- [X] T002 在 `projectLayout.js` 集中解析 [data-model.md](data-model.md) 的 `Policy.layoutVersion`、`Policy.codePath`，核验归属、链接与根隔离；在 `package.json` 收录模块。

## Phase 3: US1 直达项目（P1，MVP）
独立验收：新项目指向空根，保存不克隆；首次分析直接建立问题副本；咨询打开常驻源码而非问题副本，保留用户改动。
- [X] T003 [P] [US1] 在 `test/smoke.mjs` 覆盖新布局、默认隔离、项目咨询首条消息、真实工作路径与复用。
- [X] T004 [P] [US1] 在 `src/client/ProjectEditor.tsx` 和 `src/client/configModel.ts` 依据已保存项目发起咨询，更新 `test/settings-model.mjs`。
- [X] T005 [US1] 在 `projects.js` 保存新项目策略，按 [data-model.md](data-model.md) 约束 `Policy.layoutVersion` 与 `Policy.codePath`，拒绝冲突和未知非空根。
- [X] T006 [US1] 在 `index.js` 统一接入缓存、问题副本、环境目录及常驻源码，按保存项目投递简明任务，不重置已有源码。
- [X] T006a [US1] 仅为「搭建测试环境」新会话选择自动审查，同步编辑器说明，覆盖权限失败时不投递的情形。

## Phase 4: US2 安全过渡（P1）
独立验收：旧绑定照常工作，单独确认后未来新任务使用新空根，历史路径和提交不变；错误输入无覆盖。
- [X] T007 [P] [US2] 在 `test/projects.mjs`、`test/smoke.mjs` 验证兼容、冲突拦截、显式切换及历史保留。
- [X] T008 [P] [US2] 在 `src/client/ProjectEditor.tsx` 和 `src/client/types.ts` 展示旧布局与切换后果，单独确认迁移意图。
- [X] T009 [US2] 在 `projects.js` 按 [data-model.md](data-model.md) 的 `Policy.layoutVersion` 兼容旧策略并校验迁移请求，不改历史快照。

## Phase 5: Polish
- [X] T010 按 `specs/024-project-layout/quickstart.md` 执行离线质量门和构建，更新 `dist/client.js`、`README.md` 与 `docs/STATUS.md`，说明未实测项。

## Dependencies & Execution Order
T001 → T002 → US1 → US2 → T010。US1 中 T003/T004、US2 中 T007/T008 可分别并行。先以临时仓验证新根和会话，再核对旧版兼容与切换，最后整体交付。
