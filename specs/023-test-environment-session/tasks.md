# Tasks: 测试环境方案会话

## Phase 1: Setup
- [X] T001 对照 `index.js` 与 `src/client/ProjectEditor.tsx` 确认宿主会话、导航与来源入口。

## Phase 2: Foundational
- [X] T002 在 `index.js` 复用项目说明的鉴权及来源校验，遵守 [data-model.md](data-model.md) 的 `Source.repoUrl`、`Source.localPath`、`Source.baseBranch`。

## Phase 3: US1 一键咨询（P1，MVP）
独立验收：命令留空点击一次，打开正确的新会话，有且仅有一条首轮请求，不自动保存。
- [X] T003 [P] [US1] 在 `test/` 离线覆盖会话创建、投递、鉴权和错误分支。
- [X] T004 [P] [US1] 在 `src/client/ProjectEditor.tsx` 接入按钮、忙态防重、导航及失败提示，补充 `test/` 客户端检查。
- [X] T005 [US1] 在 `index.js` 创建独立只读规划会话，投递后返回 [data-model.md](data-model.md) 的 `Session.id`，失败脱敏。

## Phase 4: US2 根据现状规划（P2）
独立验收：缺项目说明时仍给出待确认项及工具替代建议，不实际搭建。
- [X] T006 [P] [US2] 在 `test/` 断言规划范围、缺说明降级及凭据保护。
- [X] T007 [P] [US2] 在 `index.js` 接入 README、依赖、本机和 Docker 检查要求，明确搭建、启动、测试、清理仅给建议。

## Phase 5: Polish
- [X] T008 按 `specs/023-test-environment-session/quickstart.md` 运行质量门，重建 `dist/client.js`，同步 `README.md`、`docs/STATUS.md` 与未实测项。

## Dependencies & Execution Order
T001 → T002 → US1 → US2 → T008。US1 可并行 T003/T004，US2 可并行 T006/T007；测试分文件。先验证会话链路，再收紧规划范围，整体通过后交付。
