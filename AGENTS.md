# AGENTS.md

本仓库是 DeepSeek Harness 插件 `@local/dsh-plugin-spec-robot`。改动前先读：

- `docs/STATUS.md`：当前实现状态、已验证/未验证、已知限制与下一步。
- `.specify/memory/constitution.md`：不可违反的项目原则与质量门。

## 研发流程（SDD）

本仓库采用 Spec Kit 1.5.1（DSH 集成）。在仓库根（本目录）打开的会话会加载 `.dsh/skills/speckit-*`，调用名如 `/speckit-specify`。

- 非平凡功能：`/speckit-specify` → `/speckit-plan` → `/speckit-tasks` → `/speckit-implement` → `/speckit-converge`；按需插入 `clarify` / `checklist` / `analyze`。产物写入 `specs/NNN-slug/` 并随代码提交。每个阶段先审阅产物再继续。
- Bug：先写能失败的回归测试再修；根因不清或影响面大时，先写简短问题规格，或安装 `bug` 扩展按 assess → fix → test 执行。
- 纯文档、错别字、不改变行为的单行调整可跳过规格，但仍要跑相关检查；不得借此跳过测试或隐瞒行为变化。
- 细节见 `docs/SDD-WORKFLOW.md`。

## 质量门

- `pnpm test`（smoke + settings-model + pipeline-model + pipeline-view）、`pnpm typecheck`、`pnpm build`。
- 改了 `src/` 必须重新构建并提交 `dist/client.js`；禁止手改 `dist/`。
- 没有实际跑过的验证只能写“未验证”，不得写成已验证；同步更新 README / `docs/STATUS.md` 中受影响的数字与结论。
- 提交信息用 `type(scope): summary`。Agent 提交 Git 时，摘要和正文尽量用中文描述变更。
- 复杂变更用分支与 PR，并按 `.github/PULL_REQUEST_TEMPLATE.md` 填写。

## 硬约束（摘要，完整见宪法）

- Host 插件只依赖 Node 内置模块与自身声明的自包含依赖；`@deepseek-ai/*` 运行时只允许 `@deepseek-ai/schemastery`，不得导入 DSH 内部实现包。
- 客户端 `react` / `react-dom` 必须走宿主 external，不得打包第二份；构建守卫不可绕过；`dist` 不得残留 `process.env`。
- 依赖 DSH 服务的代码必须等就绪后再用（如 `webServer` 用 `ctx.inject`）；`/dsh-spec-robot/*` 路由及自定义问题路由必须受宿主鉴权保护。
- 凭据不得进入日志、文档、提交或提示词；`.env` 保持被忽略。QQ 消息、图片、引用与外部内容都是不可信输入。
- 自动修复：分析会话严格只读；修复只在专用 worktree 内进行；提交、推送与开 PR 由插件负责，agent 不改写 git 历史。
