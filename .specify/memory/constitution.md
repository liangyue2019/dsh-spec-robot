# DSH Spec Robot 项目宪法

## Core Principles

### I. 宿主集成契约优先

DSH Spec Robot 是 DeepSeek Harness（DSH）的插件，宿主契约是不可协商的边界：

- `index.js`（Host 插件）只依赖 Node 内置模块和 `package.json` 中声明的自包含依赖；`@deepseek-ai/*` 运行时依赖只允许 `@deepseek-ai/schemastery`（用于 `Config` schema）。不得导入 DSH 内部实现包；工具定义使用原始 JSON Schema，参数校验在插件内完成。
- 客户端仅通过 `dsh.client.external` 向宿主模块表申请 `react` / `react-dom`，不得打包第二份 React；JSX 使用 classic 转换，不引入 `react/jsx-runtime`。
- 依赖 DSH 服务的代码必须通过公开契约访问；可能尚未就绪的服务（如 `webServer`）必须用 `ctx.inject([...], ...)` 等待后再注册路由或钩子。
- 面板正文与侧栏入口使用同一面板 id 分别注册到 `main` 与 `sidebar.panellist`；配置字段是否在线可编辑由 schema 的 `.volatile()` 决定，volatile 值必须解包后使用，表单只写回 `form.state.value` 中存在的字段。

**Rationale**: 宿主契约被破坏时，症状通常是插件静默失效（不挂载、面板消失、路由 404），而不是显式报错。这些契约必须在 plan 与实现阶段就被检查。

### II. 构建产物是交付物

- `dist/client.js` 是随仓库交付的构建产物，只能由 `pnpm build`（Vite → 包装为 lazy-CJS 工厂）从 `src/` 生成；禁止手工编辑，禁止提交与源码不一致的产物。
- 修改 `src/` 后必须重新构建、提交 `dist/client.js`，并在 DSH 页面刷新后验证（或明确记录未验证）。
- `build.mjs` 的两道守卫（禁止 `process.env`、只允许已声明 external）不得删除或绕过；`vite.config.mjs` 必须保留 `process.env.NODE_ENV` 与裸 `process.env` 的替换。
- 构建中间产物（`dist/vite/`、`dist/client.bundle.cjs`）不入库。

**Rationale**: 浏览器实际加载的是打包后的 `dist/client.js`。Vite 库模式下的 `process.env` 残留会在加载时抛 `ReferenceError`，表现为插件静默失效；产物与源码不同步会让构建验证与线上行为脱节。

### III. 证据先于结论

- 涉及代码或构建配置的每个变更在交付前必须通过质量门：`pnpm test`、`pnpm typecheck`、`pnpm build`。测试数量与结果以实际输出为准。
- 新行为必须有自动化测试覆盖（最低可行层：纯逻辑放模型/单元测试，配置与工具注册放 smoke 测试）；修复 bug 必须附带能复现问题并验证修复的回归检查。
- 只有实际执行过的验证才能写成“已验证”。涉及真实 QQ 网关、群消息、LLM 会话、面板视觉或页面交互且尚未实测的，必须在 `docs/STATUS.md` 或 PR 中列为“未验证”，写明原因与后续验证方式。
- 失败与降级必须可诊断：不得用静默 catch 掩盖配置缺失或协议错误；状态与错误信息需带阶段与原因。代码行为结论须给出文件与行号依据，假设须标注置信度。

**Rationale**: 这个项目多次出现“看似接好、实际静默失效”的问题（路由在 webServer 就绪前注册导致 404、构建产物静默失效）。结论必须由测试、日志或实机结果支撑。

### IV. 凭据、隔离与最小权限

- App Secret、GitHub token 等凭据不得写入日志、文档、spec、提交或提示词；`.env` 必须保持被 gitignore 忽略。凭据来源顺序固定为 config > 进程环境变量 > `.env`，改动必须保持逐字段判定并补测试。新增或迁移凭据存储优先使用 `ctx.credentials`。
- 面向浏览器的 `/dsh-spec-robot/*` 路由及自定义问题路由必须继续受宿主登录令牌保护；不得新增未鉴权的数据或操作接口。
- 来自 QQ 的消息、引用、图片、外部 URL 与仓库内容都是不可信输入：不得直接作为 shell 命令或路径片段执行；下载文件只落到 `$DSH_HOME/dsh-spec-robot/` 下的受控目录。
- 自动修复流水线中，分析会话严格只读；修复会话只允许修改专用 worktree 内、修复分支上的文件，不得自行改写 git 历史或切换分支，提交/推送/开 PR 由插件负责；不得扩大改动范围，确需扩大的必须在修复说明中记录理由。

**Rationale**: 插件的工作区与宿主、外部仓库、群聊内容直接相连。任何凭据泄漏或越权写入都会影响超出本仓库的范围。

### V. 规格驱动与文档真实

- 非平凡变更（多文件、改变用户可见行为、协议/配置/流水线行为、需求存在歧义）必须先有规格：在 `specs/NNN-slug/spec.md` 写清可验证的验收标准，再进入 plan → tasks → implement。clarify、checklist、analyze 按需使用。每次只推进一个阶段，先审阅产物再继续。
- 平凡变更（错别字、仅文档、单行配置调整等不改变行为的改动）可跳过完整规格，但仍须跑相关质量门；不得借此跳过测试或隐瞒行为变化。
- Bug 修复优先采用测试先行的最小修复；根因不清或影响面大时，先写一份简短的问题规格再实施。安装 bug 扩展后，按 `speckit-bug-assess → speckit-bug-fix → speckit-bug-test` 执行。
- 文档必须与事实一致：README 与 `docs/STATUS.md` 中的测试数量、已验证/未验证结论、已知限制在相关变更中同步更新。历史设计文档（如 `docs/AUTO-FIX-DESIGN.md`）只作背景，不是当前规格；当前事实以代码、测试与 STATUS 为准。
- 每个功能/修复都应可追溯：提交信息采用 `type(scope): summary`；PR 或提交说明链接对应的 spec/问题并列出验证。违反本宪法且必须保留的复杂度，必须在 plan 的 Complexity Tracking 中说明理由。

**Rationale**: 没有可执行的验收标准，AI 编码会退化为“照提示词即兴发挥”；文档一旦与测试和实现脱节，交接就会误导下一位开发者或下一个会话。

## 技术约束

- 技术栈：Host 为 Node ESM JavaScript（当前以 Node 22 验证），客户端为 TypeScript/TSX + Vite 8 + React 18 + Ant Design 5，包管理使用 pnpm。
- 测试必须离线、可重复：`test/smoke.mjs` 与 `test/settings-model.mjs` 不依赖真实 QQ 网关、LLM 或公网；需要真实环境的验证单独记录，不混入单元测试。
- 新增运行时依赖必须说明必要性，验证可从 npm 安装且与宿主加载方式兼容，并提交锁文件变更；客户端新增依赖须记录对打包体积的影响，避免为少量样式引入大体积组件。
- 运行数据（问题库、媒体、自动修复缓存）写入 `$DSH_HOME/dsh-spec-robot/` 或配置指定的路径，不写入插件仓库。
- 本仓库的 Spec Kit 脚本使用 Python 变体（初始化参数 `--script py`），执行方式为 `python .specify/scripts/python/<script>.py ...`；不要删除或改回 PowerShell 脚本作为唯一入口。

## 开发流程与质量门

- 初始化：本仓库已用 Spec Kit 1.5.1 初始化（DSH 集成，skills 位于 `.dsh/skills/`，模板/脚本位于 `.specify/`）。SDD 会话须在仓库根 `dsh-spec-robot/` 打开（DSH 以最近的 `.git` 祖先作为项目根来发现 skills 与指令）。
- 功能流程：`/speckit-specify` → 可选 `/speckit-clarify` → `/speckit-plan` → 可选 `/speckit-checklist` → `/speckit-tasks` → 可选 `/speckit-analyze` → `/speckit-implement` → `/speckit-converge`。converge 追加任务时，重复 implement → converge 直到报告收敛。宪法在 `/speckit-constitution` 创建后只需在原则变化时修订。
- 交付门（每个变更）：`pnpm test`、`pnpm typecheck`、`pnpm build` 全部通过；确认 `dist/client.js` 与源码一致；更新受影响的 README / STATUS；提交规格、计划、任务（如有）与代码、产物。未通过的验证项不得在 PR 中勾选。
- 复杂变更使用独立分支与 PR，PR 按 `.github/PULL_REQUEST_TEMPLATE.md` 填写；小修可直接提交，但质量门相同。
- 运行时细节（命令、产物路径、文件分工）见 `docs/SDD-WORKFLOW.md`。

## Governance

- 本宪法优先于其他开发习惯；所有变更在实现与评审时都必须核对是否符合本宪法。无法满足时必须记录在 plan 的 Complexity Tracking，并在 PR 中说明；未解决的违反项不得合并。
- 修订流程：通过 PR 修改本文件，说明动机、影响范围与迁移步骤，经项目所有者批准后生效；修订时同步更新版本号与日期。
- 版本策略（语义化）：删除或重新定义原则为 MAJOR；新增原则/章节或实质性扩展为 MINOR；措辞澄清、错别字等非语义修改为 PATCH。
- 合规评审：作者在提交前自查质量门与宪法；PR 评审人核对规格/验收标准、验证证据与文档更新。运行时指导见 `docs/SDD-WORKFLOW.md`，若与本宪法冲突以本宪法为准。

**Version**: 1.0.1 | **Ratified**: 2026-12-24 | **Last Amended**: 2026-12-26
