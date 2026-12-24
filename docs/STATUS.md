# 项目状态交接（STATUS）

> 给未来的自己或新会话看：读完这一页就能接手，不必回溯长对话。
> 最后更新：2026-12-24

## 一句话

DSH 插件 `qq-bot`：把 QQ 官方机器人接进 DeepSeek Harness，群消息经分类后登记为「问题」，在 DSH 侧栏面板查看。

## 研发流程（SDD）

本仓库已接入 Spec Kit 1.5.1（DSH 集成）。SDD 会话须在 `qq-bot/` 仓库根打开；流程、命令与文档分工见
[SDD-WORKFLOW.md](SDD-WORKFLOW.md)，原则见 `.specify/memory/constitution.md`。功能类改动先走 `/speckit-specify`。

## 仓库与目录

- 远程：`git@github.com:liangyue2019/pm-rebot.git`，分支 `main`
- 本地：`D:\PycharmProjects\pm-robot\qq-bot`（该目录本身即是 git 仓库根）
- 本机 profile：`desktop`，插件以 `link:` 方式安装

```
qq-bot/
├─ index.js            Host 插件（纯 ESM JS；唯一 @deepseek-ai 依赖是公开的 schemastery）
├─ pipelineModel.js     零依赖纯逻辑：spec/plan/报告校验、偏差/禁止文件、computeVerdict、publishGate、PR 正文
├─ testCommand.js       Node 内置 spawn 执行管理员测试命令（spawn 可注入，10 分钟超时 / 16 KiB 摘要）
├─ src/client/         面板与设置源码：index.tsx / IssuePanel.tsx / ConfigPanel.tsx / SettingsDrawer.tsx / configModel.ts / pipelineView.ts / types.ts
├─ build.mjs           Vite 构建 → 包装成 lazy-CJS 工厂
├─ vite.config.mjs     Vite 库模式配置
├─ dist/client.js      产物（已提交，2026-12-24 构建约 592 KiB）
├─ test/               四个离线脚本：smoke.mjs 45 条 + settings-model.mjs 7 条 + pipeline-model.mjs 44 条 + pipeline-view.mjs 16 条（无网络，共 112 条）
├─ .specify/           SDD 宪法、模板与脚本（Python 变体）
├─ .dsh/skills/        Spec Kit agent skills（DSH 集成）
└─ docs/               DETAIL.md 插件详情、STATUS.md 本页、SDD-WORKFLOW.md 研发流程
```

## 关键契约（踩过坑，别改错）

| 项 | 规则 |
| --- | --- |
| React | 必须走 `dsh.client.external` 的 `react` / `react-dom`，**不可打包第二份** |
| JSX | 用 classic 转换（`jsx: 'transform'`），避免 `react/jsx-runtime` 说明符 |
| `process.env.NODE_ENV` | Vite 库模式不替换，必须在 `define` 里声明，否则浏览器 `ReferenceError` 且**静默失效** |
| 面板注册 | `main`（keyed，key = 面板 id）放正文；`sidebar.panellist`（id 同值）放入口 |
| 构建守卫 | `build.mjs` 会拒绝含 `process.env` 或未声明 external 的产物 |
| Host 依赖 | 不 import `@deepseek-ai/*`；工具定义直接写原始 JSON Schema |

## 运行数据

- 运行数据根目录：`$DSH_HOME/pm-bot/`（默认 `~/.dsh/pm-bot/`，由 `DATA_DIR_NAME = 'pm-bot'` 统一决定）
- 问题库：`$DSH_HOME/pm-bot/issues.json`
- 图片证据：`$DSH_HOME/pm-bot/media/<问题编号>/`
- 自动修复缓存：`$DSH_HOME/pm-bot/autofix/`
- 凭据优先级：`config` > 进程环境变量 > `.env`（插件目录或上一级），逐字段

> 2026-12-24：数据目录从 `qq-bot/` 改名为 `pm-bot/`。代码不自动迁移旧目录；本机旧数据已手工迁移，
> 并同步改写了 `issues.json` 里的 `pipeline.worktree` 路径与各 git worktree 的指针。
> 其他旧安装升级时需按同样方式迁移，否则问题库为空、旧工作区路径失效。

## 验证状态

离线已验证（2026-12-24，001-pipeline-spec-verify 实现后）：`pnpm test` 四个脚本 112/112 通过（smoke 45、settings-model 7、pipeline-model 44、pipeline-view 16）；`pnpm typecheck` 无错误；`pnpm build` 通过并重新生成 `dist/client.js`（592 KiB，构建守卫未触发）。覆盖结构化 spec/plan 校验与拒绝、受约束修复输入/偏差/禁止文件、测试命令退出码/信号/超时/输出截断、三类验证结论、人工检查项不能自动 pass、发布门与 confirm 路由、验证报告缺失/非法、工作区改动恢复、超时/reject/sessionController 不可用、启动恢复与重新分析代次（假 sessionController + 临时本地 git 仓库，不访问真实 QQ/LLM/GitHub/公网）。详见下方「001 验证状态」。

历史已验证：网关连接（ready）、图片下载、引用提取、分类与 BUG 纠正规则、面板插槽注册、构建守卫。

真实环境已验证（2026-12-24，T052/T053 主路径）：在目标仓库 `agent-usage-statistics@v0.1.1`（基 `7a4e3be`）上用测试 issue #7 跑通分析 → 修复 → 独立验证 → `verified` → 自动发布；真实 DSH 分析/修复/验证会话可用，`exec.agent.id` 与记录的阶段 agent id 一致（`verify_report` 被接受），真实 `testCommand=node --test` 退出码 0（16/16），真实 GitHub API 创建 draft PR #3。

仍未验证 / 未覆盖：面板视觉与真实点击交互（T051）、`verify_partial` 人工确认与发布、真实 Windows 上 `testCommand` 的 shell/子进程树/超时 kill、非验证会话写 `verify_report` 的直接拒绝、验证会话修改文件后的真实恢复、真实 GitHub API 422 复用、真实 QQ 消息到问题登记与 LLM 分类全链路。T051–T053 保持任务未勾选；详见下方「001 验证状态」与 `specs/001-pipeline-spec-verify/quickstart.md` §3。

## 排障入口

| 手段 | 用途 |
| --- | --- |
| `qq_bot_status` | 网关状态、模型路由、收发计数、最近错误、上轮 turn 原因 |
| `qq_debug_event` | 最近一条入站事件的原始字段（图片/引用结构） |
| `qq_issues` | 查询/改状态 |
| 重载插件 | `plugin_manager` 禁用再启用；**改客户端产物后需刷新页面** |

## 下一步候选（按价值排序）

1. `RESUME` 断线续传：现在断线重连会丢消息
2. 会话映射持久化：插件重载后 QQ↔Agent 映射重建
3. 面板写接口：点击改状态/类型（现在只读）
4. 凭据迁移到 `ctx.credentials`
5. 暗色模式：订阅客户端 `theme` 服务，切换 antd 算法

## 常用命令

```bash
cd D:/PycharmProjects/pm-robot/qq-bot
pnpm build              # 构建（需先 pnpm install）
pnpm test               # 112 条离线测试（smoke + settings-model + pipeline-model + pipeline-view）
pnpm typecheck          # 类型检查
git push                # 仓库级 core.sshCommand 已指向系统 ssh
```

## 配置层（新增）

- `index.js` 导出 `export const Config`（schemastery 3.19.0）。Loader 据此校验插件行的 `config` 并补默认值，
  `Config.listConfigs` 能投影出 JSON Schema（实测 `status: schema`）。
- 前端配置页 `src/client/ConfigPanel.tsx` 注册到插件管理页的 `plugins.row.config`，
  key = `@local/dsh-plugin-qq-bot#qq-bot`。入口：**Plugins → 本插件 → qq-bot 行 → 配置**。
- 表单用 antd `Input` / `Input.Password` / `Input.TextArea` / `Select` / `InputNumber` / `Switch`，
  外层自带 `ConfigProvider`（zhCN + 与面板一致的色板；本包的 antd 是内置的，拿不到宿主的 Provider）。
  代价：面板产物 233 → **582 KiB**（rc-select / rc-input-number 及其图标占大头）。
- `vite.config.mjs` 的 `define` 除 `process.env.NODE_ENV` 外，还必须替换裸 `process.env`
  （个别 rc-* 依赖留着 `typeof process < "u" && process.env` 的死代码，否则构建守卫会拒绝产物）。
- 保存走 `form.mutate(ops, revision)`。字段**没有**用 `.volatile()`，所以保存会重启插件、网关短暂重连。
- 新增配置分区 `autoFix.*`（流水线占位，见 `docs/AUTO-FIX-DESIGN.md` §6）；目前只被 `resolveConfig`
  归一化，还没有消费者。
- `clientSecret` 在 schema 里标了 `.role('secret')`（投影为 `x-cordis.role = "secret"`），但仍会明文写进
  profile 的 `cordis.patch.yml`；长期仍应迁到 `ctx.credentials`。
- 新增运行依赖 `@deepseek-ai/schemastery@3.19.0`：npm 上有发布，且 Loader 用 `~standard.vendor`
  做结构化判定，所以插件自带副本不会与宿主冲突。
- **单聊（C2C）暂不开放**：`respondToC2C` 默认 `false`，且不声明 volatile，因此设置页里看不到这个开关；
  群里 `allowedGroups` 之外的消息同样静默丢弃。需要临时启用单聊时，在 profile 的
  `cordis.patch.yml` 里写 `respondToC2C: true` 并重载插件。

已验证：Config 被 Host 识别（`status: schema`）、空配置与非法枚举的校验行为、112/112 离线测试通过、网关 ready。
未验证：配置页的视觉与保存交互（需要刷新页面后人工确认）。

## 关键约束：设置表单只显示 volatile 字段

截图确认过一次「此插件的配置暂时不可编辑（Host 未暴露可写字段）」。根因在
`@deepseek-ai/dsh-settings/src/schema.ts` 的 `volatileForm()`：

```js
export function volatileForm(schema) {
  if (schema.meta.volatile) return plainSchema(schema)
  if (schema.type === 'object') { /* 递归 .dict，只保留子字段里能组成表单的 */ }
  return undefined            // ← 普通标量字段
}
```

`settings.describe()` 对返回 `undefined` 的行直接 `return []`。也就是说：

- **只有声明了 `.volatile()` 的字段会出现在设置表单里**，普通字段既不可见也不可写；
- 表单命名空间 `ns` = Loader entry 的 `options.id`（即行 id `qq-bot`，不是 `include:qq-bot`）；
- volatile 字段在 `apply` 拿到的 config 里是 `{ get() }` 引用（cosmokit 的
  `Symbol.for('cosmokit.volatile.write')` 协议），必须解包后才能当普通值用。

对应实现：
- `Config` 里给要能在线改的字段加了 `.volatile()`；`apiBase` / `tokenUrl` / `intents` / `issueRoute`
  以及「会话」那 9 项**不声明** volatile：它们或者在激活时固定，或只在聊天模式
  （`issueMode=false`）与新会话创建时有意义，在线改不会生效，就不该出现在表单里。
- `resolveConfig` 用 `unwrapVolatile()` 解包；`apply` 里 `config` 是 `let`，并订阅
  `settings/document-updated` 重新解析，所以热更新对闭包立即生效。
- `ConfigPanel` 只渲染 `form.state.value` 里存在的字段，避免对未投影字段写回空值。

表单按任务分成三个 tab：**机器人接入 / 问题记录 / 自动修复**（配置元数据在
`src/client/configModel.ts`）。三个 tab 共用一份草稿、revision 和底部保存栏；
有未保存改动、必填项未补齐时，tab 标题分别显示橙色/红色提示点。点击保存时若有
必填错误，会切到对应 tab 并聚焦/滚动到第一个出错字段。抽屉关闭前若有草稿会确认，
保存请求进行中会暂时禁用关闭，避免误以为能撤销已经发出的写入。

「会话」整组已移除（2026-12-08）：默认 `issueMode=true` 时插件走 `triage()` →
`ctx.llm.stream()` 分类，**不创建任何 Agent 会话**，所以 `agentPreset`/`workspace`/
`runTimeoutSeconds`/`sessionIdleMinutes`/`maxSessions`/`enableTools` 全部空转；
`provider`/`model`/`maxReplyChars` 虽仍有效，但按「不可在线改」处理，改为只在 YAML 里配。

## M1：只读分析流水线（已跑通）

触发：面板卡片上的「分析」按钮 → `POST /qq-bot/analyze {"id":N}`。

链路（`startAnalysis`）：

1. `syncRepoCache()`：`~/.dsh/pm-bot/autofix/repos/<slug>` 缓存克隆；已存在则 `fetch --tags --force`。
2. `resolveBaseBranch()` / `resolveDeployVersion()`：基线分支上 `git tag --merged` 取最新 tag
   （或 `latest-commit` / `tag-pattern`），排序用 `compareTags`（语义化，正式版 > 预发布）。
3. `prepareWorktree()`：`git worktree add --detach <root>/issue-<id> <ref>`，已存在则复用。
4. `spawnAnalysisSession()`：`sessionController.create({cwd})` → `resolveAgent` → `prompt(...)`。
   **注意 `prompt` 是 Remote 方法，必须传第二个参数 `AbortSignal`**，否则报
   `Cannot read properties of undefined (reading 'throwIfAborted')`。
5. 结论回写只有一条路（001 起）：分析会话必须调用 `qq_issue_pipeline action=report` 并同时带合法 `spec+plan`（`analysisAgentId` 严格绑定）；`whenIdle` 后仍无有效结构化报告 → `failed`。旧的「最后一段助手文本兜底」已移除。

实测（问题 #3「图片上传失败」，仓库 agent-usage-statistics@v0.1.0）：117 秒完成，
工作区全程 `clean`、`HEAD == v0.1.0`；模型正确判定「仓库不匹配」，并指出上传逻辑其实在
本插件里，建议改 `autoFix.repoUrl` 而不是改代码——说明分析是**基于真实代码**的。

已知限制：
- `qq_issue_pipeline` 仍是全局注册的工具，但 report/fail/fix_report/verify_report 都由插件按阶段状态 + `analysisAgentId`/`fixAgentId`/`verifyAgentId` 严格绑定（缺失或不等于调用者即拒绝，没有兼容回退）；普通会话无法写入阶段结果。
- 版本解析仍用 `git tag --merged`（需要本地缓存仓库）；探测接口是近似版。
- 分析会话跑在默认 preset 下，工具集未收窄；后续应换成专用 preset（只读 + 禁 git 写操作）。

## 自动分析（新登记的问题自动派单）

- 配置项：`autoFix.autoAnalyze`，取值 `all`（默认，全部问题）/ `high-bug`（仅高优先级 BUG）/ `off`（仅手动）。
- 触发点：`triage()` 成功 `addIssue`（及保存图片）后调用 `enqueueAutoAnalysis(issue)`；
  只有 `autoFix.enabled` 且 `repoUrl` 非空时才会入队。
- 队列：`analysisQueue` + 并发槽 `autoFix.maxConcurrent`（默认 1）；每条分析启动后
  会等到 pipeline 状态离开 `preparing`/`analyzing` 才释放并发槽，避免同时跑多个分析会话。
- **修复仍是手动**（分析完成后点「修复」）；修复会话结束后的 commit / push / 自动 draft PR 仍是自动的。
- 旧的 `autoDispatch` 字段已移除（此前只是占位、从未接线）。

## M2 / M3-C：代码修复与 compare 链接（已跑通）

用户手动在分析完成后点「修复」（`POST /qq-bot/fix {"id":N}`），流程：

1. `startFix`：校验 pipeline 状态（需 `analyzed`/`fix_failed`），工作区必须 `clean`；
   在 worktree 上建/切分支 `fix/issue-<id>`（基于解析出的 `baseSha`）。
2. `spawnFixSession`：同一个 worktree 里起新会话；brief 包含问题原文 + 上一阶段分析结论，
   要求只改工作区内的文件、不要自己 commit/push。
3. `watchFixSession`（会话空闲时触发）：`git add -A` + `git commit -m "fix(#N): …"`
   （插件用 `-c user.name=qq-bot` 显式身份），记录 `fixCommit`/`fixFiles`/`fixSummary`；
   如果没有产生改动则 `fix_failed`。
4. `publishFix`（PR 通道 C / A）：`git push <repoUrl> HEAD:refs/heads/fix/issue-<id>`，
   然后按 `autoFix.prMode`：
   - `compare-link`：生成 GitHub compare 链接
     `https://github.com/<owner>/<repo>/compare/<base>...<branch>?expand=1`，状态置 `pr_ready`；
   - `api`：用 GitHub REST API 自动创建 **draft PR**（`POST /repos/{owner}/{repo}/pulls`），
     记录 `prNumber` 与 `prUrl`（PR 的 html_url）；token 来源顺序：
     `GITHUB_TOKEN`/`GH_TOKEN` 环境变量 → `.env` → Git Credential Manager（`git credential fill`，
     不落盘、不打印）；同分支已有 open PR 时会复用；001 起自动创建失败时保留 `verified`/`verify_partial` 并写 `error`（不降回 `fixed`、不写 `publishedAt`），面板可重试。
     旧的「失败回退 compare 链接」行为已改为保留验证状态；compare 链接只由 `compare-link` 模式成功时产生。

状态机（001 新流程）：`analyzing → analyzed → fixing → verifying → verified | verify_partial | verify_failed → pr_ready`
（失败为 `failed`/`fix_failed`；`fixed` 只留给旧记录，旧 `fixed` 不可直接发布）。

问题状态的自动流转（`open/doing/review/done`）：
- 分析完成（pipeline `analyzed`）→ 若问题仍是 `open` 则改为 `doing`（处理中）；
- 自动创建 PR 成功（记录 `prNumber`）→ 改为 `review`（待审核）；
- 插件每 60 秒调用 GitHub API 检查带 PR 的问题（`syncPrStates`）：PR 审核通过（至少一个
  APPROVED 且没有 CHANGES_REQUESTED）或已合并 → `done`（已完成）；
- 启动时 `backfillIssueStatuses()` 会按现有 pipeline 补齐旧问题状态（#1/#3 → doing，#5 → review）。
  注意：自动创建的是 draft PR，draft 状态无法被 approve，需要手动 mark ready 后再 review。

实测（问题 #5「调用统计看板记住上次选择的时间范围」，agent-usage-statistics@v0.1.0）：
分析 20 秒完成；修复 40 秒完成，改动 `client.js`（+46/-4），提交 `e15dd46b`，
远端分支 `fix/issue-5` 已存在；compare 链接：
`https://github.com/liangyue2019/agent-usage-statistics/compare/main...fix/issue-5?expand=1`。

已知限制：
- 修复会话仍用默认 preset（没有强制的只读/写边界），靠提示词 + 工作区隔离约束；M3 后续应上专用 preset。
- `autoFix.testCommand` 从 001 起由插件在验证阶段实际执行（见下）；未配置测试命令或仓库没有可自动执行的测试时，验证最高为 `verify_partial`，需人工确认后才能发布。
- PR 通道 C 只生成 compare 链接；`autoFix.prMode = api` 可自动创建 draft PR（需要 GitHub 凭据，
  优先读环境变量/.env，其次询问 Git Credential Manager）。自动开 PR 失败时回退 compare 链接。
- 当前 profile 已把 `autoFix.prMode` 设为 `api`；问题 #5 已自动创建 draft PR #1
  （https://github.com/liangyue2019/agent-usage-statistics/pull/1）。
- `/qq-bot/*` HTTP 路由受 Host 登录令牌保护（401）；浏览器面板已登录可直接调用，脚本/curl 需带登录 cookie 或 token。
- **路由注册必须用 `ctx.inject(['webServer'], ...)` 等待服务就绪**：插件可能先于 webServer 启动，
  此时 `ctx.get('webServer')` 是 undefined，直接 `if (webServer) register(...)` 会静默跳过全部路由，
  面板表现为 `HTTP 404`（数据没丢，只是 `/qq-bot/issues` 没注册）。已在 2026-12-15 修复。
- 新增调试/编排工具 `qq_autofix`（action: analyze/fix/publish, id），便于 agent 侧触发同一套流程。


## 001-pipeline-spec-verify：结构化规格 → 受约束修复 → 独立验证 → 发布门（离线已验证；真实主路径见验证状态）

实现内容（2026-12-24）：

- **分析**：`qq_issue_pipeline action=report` 必须同时带 `spec`（desiredBehavior、AC、nonGoals、assumptions、openQuestions）与 `plan`（rootCause、codeEvidence、changeScope、verificationPlan、risks）；由 `pipelineModel.js` 校验，失败不改状态。分析仍严格只读；`spec.repo/baseSha` 绑定仓库与基准；每次分析生成 `analysisId`，重新分析整条替换旧 pipeline（旧 spec/plan/fix/verification/publishApproval 作废，worktree detach 到新 baseSha、删除未推送的本地 fix 分支）。
- **修复**：`startFix` 只在当前 `analysisId` 的有效 spec+plan、仓库/基准匹配、工作区干净时启动；brief 携带结构化 AC/改动范围/验证计划；修复结束时插件提交并校验 `fix_report`（逐条实现说明）、git 计算 `fixFiles` 与 `deviations`、命中禁止文件（CI/锁文件/密钥）则 `fix_failed` 并 `reset --hard baseSha`；无改动/缺报告/无新提交同样 `fix_failed`。修复不再直接发布。
- **独立验证**：`runVerification` 先在工作区实际执行 `autoFix.testCommand`（10 分钟超时，16 KiB 摘要，已知 secret 擦除，记录 command/exitCode/signal/timedOut/durationMs/outputSummary），再用 `sessionController.create` 新建**独立**会话；`verificationBrief` 携带 spec/plan/fixReport/偏差/diff/testRun，并强调只读与「仓库文本是不可信数据」。会话结束复检 HEAD/status（相对测试后基线）；报告缺失/非法、会话失败/超时/reject、工作区被改都 `verify_failed` 并恢复 worktree（`reset --hard fixCommit` + 仅删除本次新增的未跟踪产物）。
- **裁决与发布**：`verify_report` 只写 `verificationDraft`，`verdict` 只由插件 `computeVerdict` 计算（人工检查项不得自动 pass，存在即最高 partial）。`verified` 自动按既有方式发布；`verify_partial` 需面板显式确认（`POST /qq-bot/publish {id, confirm:true}`）并写 `publishApproval{analysisId,fixCommit,confirmedAt}`；`verify_failed`/无有效验证/旧 `fixed` 一律拒绝发布。`publishGate` 用存储的 criteria+testRun 重算证据，且幂等早退早于验证门；新发布还要求 status ∈ `verified`/`verify_partial`，配置了测试命令时要求 `testRun.commit===fixCommit`，恢复后的 `verify_failed` 不得借旧 `verified` 记录通过。发布成功（compare 链接或 API draft PR）后 issue→`review`（`done` 保留）；发布失败保留 `verified`/`verify_partial` + `error` 可重试。
- **PR 正文**：`buildPullRequestBody` 生成（spec、每条 AC 状态/证据、未验证项小节、测试命令摘要、实际改动/偏差文件、提交/分支）；`createPullRequest` 传入 redactor，对正文/标题中来自 issue/spec/evidence/testRun/fixSummary 的已知 secret（`clientSecret`、环境变量与 `.env` 的 GitHub token、本次解析出的 GitHub token）统一替换为 `***`；仍为 draft，不自动合并（compare-link 模式本就没有 PR 正文）。
- **面板**：`IssuePanel.tsx` 渲染规格/计划/待确认问题（warning Alert）/修复实现说明（偏差告警）/验证结果（结论、逐条状态+证据、testRun、workspaceViolations）；按钮由 `src/client/pipelineView.ts` 的 `panelActions` 决定；`verifying` 全部禁用、`verify_partial` 只出现「确认并发布（部分验证）」。旧记录缺字段不报错，旧 `analyzed`（无 spec/plan）可重分析但修复不可用，旧 `fixed` 不显示发布。
- **启动恢复**：`apply()` 中 `recoverInterruptedVerifications()` 在 `backfillIssueStatuses()` 之前把遗留 `verifying` 标 `verify_failed`（`verification.verdict='failed'`、criteria 全 unverified、testRun `not_run`、reason 含「中断」）；不恢复会话、不自动重试、不覆盖已有终态 verification。恢复不改 worktree（见已知限制）。
- **并发与 fail-closed**：每个问题有同步的内存操作占位（analyze/fix 启动、publishing 锁覆盖验证收尾→自动发布窗口），重复并发 analyze/fix、发布中的 analyze、进行中的重复验证都被拒绝；`snapshotWorkspace` 失败不再被吞掉，而是 `verify_failed` + `workspaceUnchanged=false`（绝不 verified/自动发布）。重新分析用 `git ls-remote --heads <repoUrl> refs/heads/fix/issue-<id>` 检查远端同名分支，不再用 `git branch -r --contains`（避免本地分支在基准提交时被 origin/main 误判为已推送）。
- **配置**：未新增 Config 字段/运行时依赖；复用 `autoFix.testCommand`。超时/输出上限为常量（测试可通过 `__setPipelineTestTimeoutsForTests` 注入短超时）；`settings-model.mjs` 的 4/7/11 字段计数断言仍通过。

### 001 验证状态（与 README 同步）

**离线已验证（可重复）**：

- `pnpm test` → smoke 45/45、settings-model 7/7、pipeline-model 44/44、pipeline-view 16/16（112/112；覆盖 SC-001..SC-006 与 quickstart A1–A23 的离线可测部分、发布门/confirm/PR 正文/超时/恢复/重新分析代次等）。
- `pnpm typecheck`：无错误。
- `pnpm build`：通过构建守卫，输出 `dist/client.js`（592 KiB）。
- 用**临时本地 git 仓库 + 假 sessionController/whenIdle + 假 fetch** 覆盖集成流程：分析→结构化 report→修复→fix_report→独立验证→verified 自动发布 / partial 等确认 / testCommand 失败、真实超时、注入 runner 的信号 / 报告缺失或非法 / 工作区改动 / 验证收尾快照失败（损坏 git index）/ 超时 / reject / sessionController 缺失 / 启动恢复 / 重分析（未推送本地分支在 baseSha 可重分析、远端已有分支拒绝）/ 无改动、缺或非法 fix_report、禁止文件 / 并发重复 analyze / 发布中 analyze 被拒 / 先 analyze 后并发手动 publish 被拒（verified 自动发布失败后保持未发布一致状态）/ 重复验证进行中 / API 422 复用与幂等 / PR 正文按字段 redactor 脱敏（含 `.env` GitHub token）。

**真实环境已验证（2026-12-24，T052/T053 主路径）**：

- 目标仓库 `agent-usage-statistics@v0.1.1`（基 `7a4e3be`，测试提交 `7a4e3be` 已推送到 main，tag `v0.1.1` 已推送到远端）；profile `desktop`，`autoFix.testCommand=node --test`，`prMode=api`。
- 新增测试 issue #7（`INVALID_ARGUMENT` 错误码应归类为参数校验失败）；真实 DSH 分析会话产出 `spec`（4 条自动检查 AC）与 `plan`，`analysisAgentId` 与记录一致；修复会话产出 `fixReport`、2 个改动文件、无偏差；独立验证会话 `verifyAgentId` 与 `verify_report` 写入被接受；插件执行 `node --test` 退出码 0（16/16）、无超时、工作区复检未变化；总体结论 `verified`；随后自动发布成功，创建 **draft PR #3**：https://github.com/liangyue2019/agent-usage-statistics/pull/3 ，问题状态 `review`。
- 这同时证明真实 DSH 会话中 `exec.agent.id` 与 `resolveAgent().agent.id` 在该版本/profile 下一致（分析、修复、验证三个阶段均成功绑定），并验证真实 GitHub API 创建 draft PR 的成功路径。

**仍未验证 / 未覆盖（不得写成已验证）**：

- 真实面板视觉、旧数据页面渲染、新状态标签、待确认 Alert 与实际点击交互（T051）；只验证了纯函数、类型与运行中工具 schema。
- `verify_partial` 人工确认路径、人工检查项在真实流水线中的 partial 展示、验证失败/超时/重试路径。
- 真实 Windows 上 `testCommand` 失败、超时与 `kill()` 子进程树/孙进程清理；离线只验证了退出码、注入 runner 的信号/截断/error 路径与一次成功命令。
- 非验证会话直接调用 `verify_report` 被拒绝（本次在状态已为 `pr_ready` 后尝试，被状态门拒绝；未在 `verifying` 状态中直接验证权限门）、验证会话修改文件后的真实恢复、工作区快照失败的真实会话场景（离线已测）。
- 真实 GitHub API 的 422 复用路径（成功创建 draft PR 已实测，422 复用仍只有假 fetch 离线验证）。
- 真实 QQ 消息到问题登记、LLM 分类与问题面板显示的全链路（与本次改动无关，沿用原「未验证」）。
- T051–T053 未执行全部场景；`tasks.md` 中保持未勾选，未把部分覆盖写成全部通过。

### 已知限制（001）

- 验证「只读」是提示词 + 事后快照，不是 OS 级只读；验证会话默认 preset 工具集未收窄，恶意会话「改了又还原」无法检测。
- `testCommand` 是管理员提供的 shell 字符串，视为可信；只来自 config，不拼接 issue/仓库/模型文本；只在专用 worktree 执行。超时后 `kill()` 在 Windows 上可能残留孙进程。
- `testRun.outputSummary` 会写入问题库/PR 摘要，只擦除已知 secret（`clientSecret`、`GITHUB_TOKEN`/`GH_TOKEN`）并截断 16 KiB；未知敏感内容仍可能被测到并记录。
- 已知 secret 擦除范围：`clientSecret`、环境变量与 `.env` 的 `GITHUB_TOKEN`/`GH_TOKEN` 会在测试输出摘要落库前擦除。**仅由 Git Credential Manager (GCM) 解析出的 GitHub token 在测试命令执行时还未知，因此不会从 pre-publish 的 `testRun.outputSummary`（及其他入库文本）中擦除；该 token 会在发布路径通过显式 token redactor 从 PR 正文/标题中擦除。** 原始 issue/spec/evidence 文本不会整体重写。
- 验证会话 `whenIdle` 超时后底层会话可能仍在运行，迟到的 `verify_report` 会被状态/代际拒绝；不依赖取消成功。
- compare-link 模式没有插件生成的 PR 正文（验证信息在问题记录/面板）；只有 `prMode='api'` 才生成 draft PR 正文。
- 阶段工具写入按 agent id 严格绑定；2026-12-24 的一次真实流水线（desktop profile、v0.1.1 目标仓库）中 `verify_report` 被接受，证明该环境 `exec.agent.id` 与 `resolveAgent().agent.id` 一致；其他 DSH 版本或会话形状仍需回归确认。
- 旧记录不迁移；旧 `fixed` 即使手工带 verification 也按评审决议拒绝直接发布。
- 旧的自动分析兜底（最后助手文本 → analyzed）已移除：升级前未完成的 `analyzing` 会话在空闲后会被标 `failed`，需要重新分析。
- 启动恢复只改状态，不清理遗留的专用 worktree：若崩溃时验证会话或测试命令留下未提交改动/未跟踪文件，之后 `startFix`/`startAnalysis` 会以「工作区不干净」拒绝；需人工检查该问题 worktree 并清理（`reset --hard <fixCommit>` + 只删验证新增的未跟踪文件）后继续。插件不在启动恢复中自动清理，以免误删用户文件。

## 入口

- **问题面板右上角「设置」图标按钮 → 右侧抽屉**（推荐入口）：抽屉里就是同一份配置表单，
  数据来自客户端 `configForms.get('qq-bot')`；关闭抽屉不影响面板轮询。
- 插件管理页 **Plugins → 本插件 → 行标题（带 ›）**：官方入口，同一份表单。

抽屉的关闭控件是**自绘**的：`closable={false}` + 标题栏里自己的 × 按钮 + 底部「关闭」。
原因：antd 内置的 × 在宿主页面里点了没反应（未定位到根因），自绘节点使用同一个 `onClose` 回调，
另外留了底部按钮作为第二条路径。
