# 开发与维护

面向修改本插件的开发者。用户使用说明见 [../README.md](../README.md)；研发流程（规格驱动开发）见 [SDD-WORKFLOW.md](SDD-WORKFLOW.md)；当前进度与已知问题见 [STATUS.md](STATUS.md)。

## 仓库结构

```text
qq-bot/
├─ index.js                 # Host 插件：QQ 网关、会话路由、问题面板后端、自动修复流水线
├─ pipelineModel.js         # 流水线纯逻辑：校验、偏差、裁决、发布门、PR 正文
├─ testCommand.js           # testCommand 执行器（可注入 spawn）
├─ package.json             # DSH bundle / client 清单
├─ cordis.patch.yml         # bundle 插入 qq-bot 插件行
├─ dist/client.js           # 客户端构建产物（必须随 src/ 变更一起提交）
├─ src/client/              # React/TSX 客户端面板与设置表单
├─ test/                    # Node 离线测试
├─ docs/                    # 用户、配置、排错、状态等文档
├─ specs/                   # Spec Kit 功能规格与计划
├─ .specify/                # Spec Kit 宪法、模板与脚本
└─ .dsh/skills/             # DSH 的 Spec Kit skills
```

## 安装到本机 profile（开发）

客户端面板用 TypeScript + TSX 写，由 Vite 构建并包装成 DSH 要求的 lazy-CJS 工厂：

| 命令 | 作用 |
| --- | --- |
| `pnpm install` | 安装 antd / vite / typescript 等开发依赖 |
| `pnpm build` | Vite 构建 → 包装 → `dist/client.js` |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm test` | smoke + settings-model + pipeline-model + pipeline-view 离线测试 |

开发时通常把仓库以 `link:` 方式加入 profile（当前本机为 `desktop` profile 的 `node_modules/@local/dsh-plugin-qq-bot` 指向本仓库）。修改 Host 代码后重载插件；修改 `src/client/` 后必须 `pnpm build` 并刷新页面。`dist/client.js` 需要提交进仓库，否则其他 clone 无法加载客户端。

## 工程约束

- Host 为 ESM JavaScript，不 import DSH 内部实现包；唯一的 `@deepseek-ai/*` 运行时依赖是公开的 `@deepseek-ai/schemastery`（用于 `Config` schema）。工具定义直接写原始 JSON Schema，参数校验在插件内完成。
- 客户端 `react` / `react-dom` 通过 `dsh.client.external` 向宿主模块表申请，不能打包第二份 React；JSX 使用 classic 转换。
- 依赖宿主服务的代码必须等就绪后再使用，例如 HTTP 路由必须在 `ctx.inject(['webServer'], ...)` 内注册。
- 完整硬约束见 [.specify/memory/constitution.md](../.specify/memory/constitution.md)。

## 客户端构建细节

### 打包与体积

当前使用 Vite 8（Rolldown + Oxc 压缩）。Vite 8 已移除内置 esbuild，因此配置使用 `minify: 'oxc'`，不再使用 `minify: 'esbuild'`。

体积演进：

| 阶段 | 原始 | gzip | brotli |
| --- | --- | --- | --- |
| 手写 JS（零依赖） | 12 KiB | — | — |
| antd 全量（Card + Typography 等） | 494.7 KiB | 161.4 KiB | 134.0 KiB |
| 去掉 Card / Typography，卡片手写 | 253.5 KiB | 83.0 KiB | 69.6 KiB |
| 修正 `process.env` 替换后（dev 分支被摇掉） | **233.3 KiB** | **77.4 KiB** | **65.2 KiB** |

> 当前产物（含三 tab 设置面板、001/002/003 流水线面板与只读「Spec 改动」Drawer）约 **600 KiB**（`dist/client.js` 614,756 字节），为 `pnpm build` 的输出；上表是早期阶段的记录，gzip/brotli 未重测。

结论：**体积的决定因素是用了多少个 antd 组件，不是打包器**。同一组件集下 esbuild 与 Vite 产物的差异很小；antd v5 是 CSS-in-JS，样式引擎和主题 token 在运行时必须进入 JS。`Card` 和 `Typography` 各占约 270–280 KiB，改用手写 div 后去掉近一半体积。新增 UI 组件时需关注体积影响。

### `process.env.NODE_ENV` 陷阱

Vite 库模式不会替换 `process.env.NODE_ENV`；antd 与 rc-* 里有大量 `process.env.NODE_ENV !== 'production'` 判断。浏览器没有 `process`，残留引用会在模块加载时抛 `ReferenceError`，表现为插件**静默失效**（`apply` 不执行，侧栏入口消失）。

必须在 `vite.config.mjs` 显式声明：

```js
define: { 'process.env.NODE_ENV': '"production"' }
```

`build.mjs` 有两道构建守卫，任一不满足就构建失败：

1. 产物中出现 `process.env`；
2. 产物 `require` 了未声明的 external 模块。

用 Node 模拟模块表测试产物时，需要把 `process` 参数置为 `undefined`，否则 Node 自带 `process` 会导致测试假通过。

`react` / `react-dom` 由宿主通过 external 提供，不能内联进产物。组件库使用 Ant Design 5；面板样式通过 `ConfigProvider` 统一主题与中文 locale。003 新增的 `src/client/SpecChanges.tsx` 导出 `SpecChangesBlock` 与 `SpecChangesDrawer`，复用 `SettingsDrawer` 已引入的 antd `Drawer`/`Button`/`Tag`，没有新增依赖，也没有把 React 或 React DOM 打进产物。

## 问题模式实现细节

- 入站事件里的图片位于 `msg_elements[].attachments`（不是顶层 `attachments`）；被引用消息位于 `parallel_message.msg_nodes`，引用标记在 `message_scene.ext` 的 `ref_msg_idx=...`。机器人拿不到 QQ 客户端界面截图，记录的是原图与引用文本。
- 分类器直接调用 `ctx.llm.stream()`，不创建可见会话；解析失败或无 LLM 服务时回退关键词规则。
- 问题库与媒体默认位于 `$DSH_HOME/pm-bot/`；路径常量见 `index.js` 的 `resolveDataPaths`。
- 面板通过 `main`（keyed）+ `sidebar.panellist`（同 id）注册；点「返回对话」调用 `ctx.layout.selectPanel(null)`。
- 聊天模式使用 `group:<openid>` / `c2c:<openid>` 会话映射，同一 QQ 会话串行处理；QQ 侧的 token、事件字段和断线重连细节见 `index.js` 顶部模块注释。

## QQ 接入与消息处理细节

- 出站 WebSocket 链路：取 `access_token` → 取网关 → `HELLO` → `IDENTIFY` → 心跳 → 事件分发；`access_token` 提前 60 秒刷新；断线指数退避重连（1 秒起，上限 60 秒），处理 `RECONNECT` / `INVALID_SESSION`。
- 支持群 @ 消息与单聊（C2C）事件；清洗 @ 标记、忽略空消息；可按 `allowedGroups` 限制群、按 `replyPrefix` 加前缀。
- 被动回复以事件 ID 作为 `msg_id`，序号按**单条消息**计（1..5），不是按会话累加；长文本按 `maxReplyChars` 分段，默认最多 5 段。
- 聊天模式的会话映射保存在内存中的 `sessionIndex`：同一 QQ 会话串行执行；按 `sessionIdleMinutes` 回收、`maxSessions` 限制数量（LRU）；新会话使用 `agentPreset` / `workspace` / 显式模型路由。
- 工具注册受凭据完整性和 `enableTools` 控制；出错时按 `session` / `run` / `reply` 阶段记录并在 QQ 中回报原因。
- HTTP 路由在 `ctx.inject(['webServer'], ...)` 内等待宿主服务就绪后注册；`/qq-bot/issues` 为只读数据路由，`/qq-bot/media/...` 提供带路径穿越保护的媒体读取，均受宿主登录令牌保护。

## 配置表单结构

设置表单结构在 `src/client/configModel.ts`，三个 tab（机器人接入 / 问题记录 / 自动修复）共享草稿和保存入口。修改字段时要同步更新 Host 的 `Config` schema、`configModel.ts` 与 `test/settings-model.mjs` 的字段计数断言。字段说明见 [CONFIGURATION.md](CONFIGURATION.md)。

## 研发流程与验证

本仓库采用 Spec Kit（`specify-cli 1.5.1`，DSH 集成）。SDD 会话需要在 `qq-bot/` 仓库根打开，才能发现 `.dsh/skills/speckit-*`；日常流程、产物与质量门见 [SDD-WORKFLOW.md](SDD-WORKFLOW.md)。当前功能规格、计划、任务、checklist 与验证步骤见 [specs/001-pipeline-spec-verify/](../specs/001-pipeline-spec-verify/)、[specs/002-sdd-doc-sync/](../specs/002-sdd-doc-sync/) 与 [specs/003-card-analysis-layout/](../specs/003-card-analysis-layout/)，已执行与未执行的验证项以 [STATUS.md](STATUS.md) 为准。

离线质量门：`pnpm test`、`pnpm typecheck`、`pnpm build`。当前测试文件包括 `test/smoke.mjs`、`test/settings-model.mjs`、`test/pipeline-model.mjs`、`test/pipeline-view.mjs`，共 165 条测试（smoke 71 + settings-model 8 + pipeline-model 60 + pipeline-view 26；修改代码后以实际输出为准）。设置字段计数为 `4 / 7 / 12`（002 新增 `autoFix.sddMode`）。真实环境验证（真实 DSH 会话、面板 UI、GitHub API 等）不纳入 `pnpm test`，按三份 quickstart（001 / 002 / 003）§3 执行并记录。仓内没有 React 渲染器、jsdom、testing-library 或 react-test-renderer 依赖，也没有新增；`test/pipeline-view.mjs` 对卡片 UI 用 Node `readFileSync` 做源码契约断言（旧 001 也统一折叠、旧 001 兼容简述回退、默认折叠、aria、分析详情与修复验证详情两个独立区域、状态复位、按钮同行与区块顺序、折叠外保留、只读 Drawer 无网络调用），视觉/点击/Esc/轮询仍需按 003 quickstart §3 人工验证。

002 的离线测试约定：`createPipelineHarness({ sdd: true })` 在初始提交前写入 `.specify/memory/constitution.md`、`.specify/templates/*`、`.specify/scripts/*` 与 `specs/001-existing`、`specs/002-other` 的 spec/plan/tasks，供受保护路径与历史保留断言使用；`{ sdd: { onlySpec: true } }` 只写 `specs/001-existing/spec.md` 用来测补建 plan/tasks。`createRepoFixture`/`createPipelineHarness` 仍只用临时本地 git 仓库、假 `sessionController`/`whenIdle`/`fetch`，不访问真实 QQ、LLM、GitHub 或公网。分析只读回归覆盖 report 后写提交、`git rm --cached` 的恢复顺序与失败/无报告分析后的清理，需保持 `watchAnalysisSession` 的 idle 复检与 `startFix` 首次修复 HEAD/clean 门不被回退。

003 的离线测试约定：新报告的 `brief` fixture 一律是 `{ summary, featurePaths, candidates }`（落库为 v2）；额外的旧 002 v1 fixture（`schemaVersion: 1` + `analysis` + `direction`）只用于兼容测试，不迁回新报告。`test/pipeline-model.mjs` 覆盖 `validateBrief` 的 300/301 ASCII 与 emoji（按 code point）、trim/内部换行、空/仅空白/旧形状-only 拒绝，以及 `validateStoredBrief` 的新旧双形状兼容与不改入参；`test/pipeline-view.mjs` 覆盖 `briefSummary` 的 299+`…` 裁剪、旧 001 无 `brief` 回退旧 `pipeline.summary`（trim/300/301/emoji、无 summary 不伪造、stale brief 不回退）、`specChangesForDisplay` 矩阵、`briefIsCurrent` 旧 v1 与 UI 源码契约；`test/smoke.mjs` 覆盖 report 边界（300/301/emoji 落库/拒绝、无半成品）、schema/prompt 断言，以及旧 002 v1 `brief` 仍能经 `startFix` 完成修复与自动发布且字段不被改写。`pipelineView.ts` 的 `briefSummary`/`briefFeatures`/`briefIsCurrent`/`specChangesForDisplay` 是无 React/antd/IO 的纯函数，可由 Node 直接 import 测试。修改 `src/` 后必须用 `pnpm build` 重新生成并纳入提交 `dist/client.js`（不得手改），当前构建约 600 KiB。
