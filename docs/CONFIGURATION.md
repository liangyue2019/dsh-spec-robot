# 配置参考

DSH Spec Robot 通过 DSH 设置页提供常用配置，也可以在 profile 的 `cordis.patch.yml` 中覆盖字段。升级时请按[迁移计划](../specs/005-spec-robot-brand/plan.md)核对插件行、问题库、媒体和 worktree。

## 在哪里配置

- **推荐：设置页 / 面板设置抽屉**。DSH 设置 → 插件 → DSH Spec Robot → 配置，或问题面板右上角的设置图标。界面分三组：**机器人接入 / 问题记录 / 自动修复**。设置修改先保存在草稿中，点击保存后提交。
- **Profile 覆盖**：在 `$DSH_HOME/profiles/<profile>/cordis.patch.yml` 中配置 `id: dsh-spec-robot` 的 `config`。该行的 `config` 是整体替换，写入时需要保留所有需要的字段。
- 保存后，部分字段即时生效；标注需要重载的字段、以及未在设置页显示的字段，需要重载插件（禁用再启用，或重启 DSH）。修改 `.env` 和进程环境变量后也需要重载插件。

## 机器人列表（010）

机器人单独保存，立即生效；设置页底部保存的是共享设置。名称唯一，同平台账号不可重复，编辑原账号时密码留空保留。群白名单和私聊按实例配置。多实例共用分类模型、问题库，按所属项目使用自动修复策略。

以下三端的单账号、密钥、启停和消息策略字段仅用于旧配置初始化。首次增删、编辑或启停将三端当前值（含从环境解析的密钥）一起保存到宿主凭据记录，之后即使列表为空也不再读旧值作为连接配置。原配置不会被删除。不要直接删除凭据记录，否则下次启动将重新使用旧配置。

## 项目路由（013）

项目和机器人可以互相多选。项目侧修改不会替换机器人关联的其他项目；从单项扩展到多项时，原单项不会自动变成优先项。需要兜底时在「项目路由」显式选择机器人默认项目。手动清空全部关联后，不再使用系统默认项目。

群聊规则按机器人和原始群 ID 匹配，可从该机器人已登记的群问题中选择或手填（不带 `group:`）。同群一条规则，可选多个关联项目。未匹配群规则或私聊使用该机器人的全部关联项目。白名单和私聊开关仍然生效。删除关联不得留下空的群规则；先修改或移除受影响的规则。

独立的 `#项目标识` 只从当前消息正文解析，不从引用、网址锚点或数字问题号推断项目。匹配时必须在允许范围内；无效、冲突和越界不回落到默认项目。无标识则取唯一候选，多个候选先智能匹配。待分配问题由面板操作人一次性分配至任一未归档项目，不启动自动任务。升级前备份问题库；不要直接降级运行旧版本，旧程序不能识别多项目任务。

## 说明生成与智能归属（014）

- 「从 README 生成」按基线分支（留空为 HEAD）读取根目录常见 Markdown、中文变体、RST 或纯文本 README。仅接受不超过 1 MiB 的普通 UTF-8 文件，最多摘取前 12000 个 UTF-16 单元。远程使用临时浅仓库，不检出。本地优先，两项都填时检查 origin。说明最多 500 字，生成只更新草稿，保存后生效。
- 沿用问题分类模型或 DSH 默认模型。生成时发送 README 摘选；匹配时另发正文、标题、摘要（分别最多 2000、200、1000 个 UTF-16 单元）、类型及候选名称、标识、说明，不发送仓库配置或项目 ID。会遮蔽已知凭据和部分常见密钥格式，不能替代人工检查。请只对有权提交给模型的内容使用此功能。
- 018 起仅保存最近一次匹配诊断。重新识别（卡片按钮或 `spec_robot_issues` 的 `rematch` + `id`）使用历史原文和已有归纳，不重新分类。按当前机器人账号及会话范围复核。仅智能匹配成功才替换整条问题的归属，规则直达、默认项和不确定结果均不改派。若已排队、已有进度或匹配期间问题或候选被修改，拒绝覆盖。
- 017 起，群规则限定后的多候选也参与；机器人默认项改为兜底。入队固定候选，模型返回后复核，候选变化时待分配。无正文、没有可用说明、选中空白或重复说明、输入过长、模型异常或 10 秒超时均回退到范围内默认项（仍按默认项策略），没有则待分配。
- 仅接受合法且不重复的候选，每项模型自报置信度至少 0.85，提供不同分工（兼容原单选结果）。不合格整组放弃；分数不是准确率保证。智能归属不自动启动代码分析，请先核对各项目分工。

## 飞书（008）

使用中国区企业自建应用机器人。旧配置按配置 > 进程环境 > 下述 `.env` 逐字段取值。

| 字段 | 默认 | 说明 |
|---|---|---|
| `feishuEnabled` | false | 启用飞书，可单独运行 |
| `feishuAppId` | 空 | App ID，回退 `FEISHU_APP_ID` |
| `feishuAppSecret` | 空 | App Secret，回退 `FEISHU_APP_SECRET` |
| `feishuAllowedGroups` | [] | 每行一个 chat_id，留空不限群，群消息仍需提及本机器人 |
| `feishuRespondToC2C` | false | 允许用户单聊 |

参考[应用配置说明](https://open.feishu.cn/document/develop-an-echo-bot/faq)：开启机器人并申请群聊提及 `im:message.group_at_msg:readonly`、发送回复 `im:message:send_as_bot`；单聊另需 `im:message.p2p_msg:readonly`。如需读取截图，按[消息资源接口](https://open.feishu.cn/document/server-docs/im-v1/message/get-2)申请适用的读取权限（如 `im:message:readonly`），先核对授权范围。无需主动申请全部群聊消息。保持插件运行，订阅长连接 `im.message.receive_v1`，完成发布与可见范围设置。

面板已连接不代表权限或事件订阅已生效。无回复时检查应用版本、群成员、白名单、是否 @本机器人、私聊开关及是否有其他实例分流。支持文本、图片和富文本；按消息读取前 5 张图片，每张上限 10 MiB。下载失败会保留已登记的问题并提示；聊天模式只接收文本。事件先确认再异步处理，队列仅在内存中，停止插件前请等待在途任务结束。

## 企业微信（007）

智能机器人 API 长连接，群内 @ 或获准私聊；以下旧配置修改后需要重载。启用后在「机器人接入」的对应卡片查看连接状态和运行诊断。认证失败请核对机器人类型、凭据及是否有其他实例使用同一个 BotID。

| 字段 | 默认 | 说明 |
|---|---|---|
| `wecomEnabled` | false | 启用企微，独立于 `qqEnabled` |
| `wecomBotId` | 空 | BotID，回退 `WECOM_BOT_ID` |
| `wecomSecret` | 空 | 长连接密钥，回退 `WECOM_SECRET` |
| `wecomAllowedGroups` | [] | 每行一个 chatid，留空不限群 |
| `wecomRespondToC2C` | false | 接受企微单聊 |

旧配置按字段取配置 > 进程环境 > 下述 `.env`。图片仅接受 `ww-aibot-img-1258476243.cos.ap-guangzhou.myqcloud.com` 的 HTTPS 地址，不跟随重定向；其他域名待联调确认。PNG/JPEG/WebP/GIF，单图 15 秒、10 MiB，每条前 5 张。失败不撤销已登记问题。聊天模式不传图给模型。

## QQ 凭据（旧配置初始化）

`appId` / `clientSecret` 按以下优先级**逐字段**取值：

1. `cordis.patch.yml` 中的 `config`
2. 进程环境变量 `QQBOT_APP_ID` / `QQBOT_CLIENT_SECRET`
3. `.env` 文件

`.env` 文件按顺序查找，使用第一个存在的：

1. `QQBOT_DOTENV` 环境变量指定的路径
2. 插件目录中的 `.env`
3. 插件目录的上一级目录中的 `.env`

`.env` 支持注释、`export` 前缀、单引号和双引号：

```
QQBOT_APP_ID=你的AppID
QQBOT_CLIENT_SECRET=你的AppSecret
```

`.env` 必须保持在 `.gitignore` 中。不要把 `!!js process.env.X` 写进 patch，取值不可靠；不要在文档、日志或 issue 中记录凭据。桌面版修改进程环境变量后需要完全退出并重启 DSH。

缺少凭据的实例显示「待配置」，主动停用的实例显示「已停用」，均不影响其他机器人或问题服务。列表接管后，在「机器人接入」编辑目标机器人以更换密钥。多台 QQ 请用 `spec_robot_channel_status` 逐台查看；`spec_robot_qq_status` 的网关信息只对应首台 QQ。

## 机器人接入

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `qqEnabled` | `true` | 启用 QQ 收发；重载插件后生效，不影响问题面板 |
| `appId` | `''` | QQ 机器人 AppID；留空回退环境变量和 `.env` |
| `clientSecret` | `''` | QQ 机器人 AppSecret；留空回退环境变量和 `.env` |
| `allowedGroups` | `[]` | 群 openid 白名单；留空表示不限制 |
| `replyPrefix` | `''` | 每条回复的前缀文案 |
| `respondToC2C` | `false` | 是否响应单聊（C2C）；可在列表逐台开启 |
| `agentPreset` | `''` | 聊天模式下新会话使用的 Agent preset；留空使用默认 preset，改动需重载 |
| `workspace` | `''` | 聊天模式下 Agent 会话的工作目录；留空使用 DSH 默认目录 |
| `provider` / `model` | `''` | 分类/聊天使用的模型路由；成对填写才生效，留空使用 DSH 当前默认模型，即时生效 |
| `maxReplyChars` | `1500` | 单条回复最大字符数 |
| `runTimeoutSeconds` | `600` | 聊天模式下等待一轮 Agent 的超时秒数 |
| `sessionIdleMinutes` | `120` | 聊天模式会话空闲回收时间；`0` 表示不主动回收 |
| `maxSessions` | `20` | 聊天模式同时保留的 Agent 会话上限 |
| `enableTools` | `true` | 聊天模式群会话是否允许工具调用；关闭后为纯聊天 |
| `apiBase` | `https://api.bot.qq.com` | QQ 开放平台 API 基址，通常不用改 |
| `tokenUrl` | `https://bots.qq.com/app/getAppAccessToken` | access token 接口，通常不用改 |
| `intents` | `33554432` | 网关事件订阅位图，默认只订阅群/单聊 @ 消息 |

其中 `agentPreset`、`workspace`、`maxReplyChars`、`runTimeoutSeconds`、`sessionIdleMinutes`、`maxSessions`、`enableTools`、`apiBase`、`tokenUrl`、`intents` 不在设置表单中，需要通过 profile 的 `cordis.patch.yml` 修改并重载插件。

## 问题记录

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `issueMode` | `true` | 是否把群消息分类并登记为问题；关闭后进入聊天模式 |
| `issueKinds` | `['bug','optimization']` | 允许登记的问题类型 |
| `defaultReply` | 内置文案 | 判定为“不是问题”时的回复 |
| `issueStorePath` | `''` | 问题库路径；留空使用 `$DSH_HOME/dsh-spec-robot/issues.json` |
| `issueRoute` | `/dsh-spec-robot/issues` | 问题面板只读 HTTP 路由；改动需重载 |

### 问题模式的行为

- 入站群消息先经过分类器（直接调用 LLM，不创建可见的 DSH 会话）；解析失败或没有 LLM 服务时回退关键词规则。
- 分类器判定为问题时，消息写入问题库并回复登记结果；否则回复 `defaultReply`。
- 问题类型和优先级沿用分类结果；`bug` 可有高/中/低优先级，非 bug 默认低优先级。
- 优先级含义：高=阻塞主流程、数据错误或多人受影响；中=功能异常但可绕行；低=体验、文案或小建议。
- 入站图片（`msg_elements[].attachments`）与引用文本会被记录；图片保存到 `$DSH_HOME/dsh-spec-robot/media/<问题编号>/` 并在面板中预览。
- 面板展示编号、类型、状态、标题、摘要、提交者、图片；每 15 秒刷新一次。
- 不在 `allowedGroups` 中的群消息、以及未开启单聊时的 C2C 消息会被忽略。

## 自动修复

**本机设置**只编辑总开关和自动分析并发。其余策略在「项目管理 → 编辑」或「自动修复 → 项目修复状态 → 配置」维护，点击保存项目立即独立生效。项目配置和历史执行快照保存在本地问题库，不要在仓库 URL、说明或命令中填写任何凭据。项目标识可选，须字母开头、最多 24 位，支持数字、下划线和短横线，保存时转大写并检查唯一性。

旧版默认项目首次编辑前读取旧的共享策略，首次保存项目后不再继承。旧版 `repoUrl` 中的绝对路径编辑时会移至本地路径；若需要发布，须另填远程地址。原共享配置仍保留以便兼容。其他项目默认不启用自动修复。

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `autoFix.enabled` | `false` | 本机总开关控制所有新任务；开启后，未归档且有来源的项目可手动只读分析。自动分析、修复及发布另需项目开关开启 |
| `autoFix.localPath` | `''` | 项目本机 Git 根目录绝对路径；优先于远程，仅读取提交，不使用未提交文件 |
| `autoFix.codePath` | `''` | 项目代码保存父目录，留空沿用 `$DSH_HOME/dsh-spec-robot/autofix`。使用本机绝对目录，避开源仓库、盘符根目录和链接。缓存及工作区按项目隔离，新一轮分析时才创建。检测仓库不检查该目录的写权限。 |
| `autoFix.testTimeoutSec` | `600` | 项目测试命令超时（1–3600 秒，整数） |
| `autoFix.autoAnalyze` | `all` | 新问题自动分析规则：`all` / `high-bug` / `off` |
| `autoFix.sddMode` | `auto` | 目标仓库 Spec Kit 文档兼容：`auto`=工作区存在 `.specify/` 才启用；`off`=关闭（不读/不写/不要求 SDD 文档）；`on`=强制启用但不会自动创建 `.specify/`。模式在每次分析开始时快照，修改只影响之后开始的新分析 |
| `autoFix.maxConcurrent` | `1` | 自动分析的并发上限；手动分析与修复不计入 |
| `autoFix.repoUrl` | `''` | 目标仓库地址（SSH 或 HTTPS） |
| `autoFix.baseBranch` | `''` | 基线分支；留空读取 `origin/HEAD`，通常为 `main` |
| `autoFix.deployRef` | `latest-commit` | 新项目取最新提交；旧默认策略保留 `latest-tag`。支持 `latest-tag` / `latest-commit` / `tag-pattern` |
| `autoFix.tagPattern` | `''` | `tag-pattern` 模式使用的正则；该模式下必填 |
| `autoFix.prMode` | `compare-link` | `api`=GitHub REST API 创建 draft PR；`compare-link`=推送分支并生成比对链接。`gh` 选项目前在代码中未实现，行为等同 `compare-link` |
| `autoFix.testCommand` | `''` | 验证阶段由插件在 worktree 中实际执行的命令，例如 `node --test`、`pnpm test`；留空最高只能得到部分验证 |
| `autoFix.mirrorDir` | `''` | 预留字段，当前未使用 |
| `autoFix.worktreeRoot` | `''` | 预留字段，当前未使用 |

自动修复的完整流程和发布规则见 [AUTO-FIX.md](AUTO-FIX.md)。GitHub API 发布需要 `GITHUB_TOKEN` / `GH_TOKEN`（环境变量或 `.env`）或 Git Credential Manager 中已有的 github.com 凭据；SSH 仓库需要可用的 SSH 密钥。

### 分析简述与卡牌展示（非配置）

这不是配置项：新分析报告必须提交 `brief.summary`（trim 后 1–300 个 Unicode code point；bug 写根因/影响，优化写方向/目标），超长会被拒绝而不是截断。问题卡默认只显示「简述」，完整分析、文件、步骤、规格与计划收在默认折叠的「展开分析详情」中；修复说明、修复实现说明与验证结果收在独立的默认折叠「修复与验证详情」中（`sddViolations` 与 `pipeline.error` 始终可见）；涉及 Spec Kit 时，详情末尾与「Spec 改动」只读抽屉展示计划/实际的 feature 路径和文档文件，候选仅标注为未确定、不授权也不计入数量。旧 002 记录的 `analysis`/`direction` 仅做兼容读取（不改写、仍可修复）；旧 001 无 `brief` 时也用旧 `pipeline.summary` 在显示层派生 ≤300 字简述（无 summary 不伪造简述），并进入同一折叠布局，不改写存储。本功能未新增任何配置字段，详见 [AUTO-FIX.md](AUTO-FIX.md)。

## 运行数据

默认根目录为 `$DSH_HOME/dsh-spec-robot/`（未设置 `DSH_HOME` 时为 `~/.dsh/dsh-spec-robot/`）：

- `issues.json`：问题库与每条的流水线状态
- `media/<问题编号>/`：从 QQ 入站事件保存的图片附件
- `autofix/repos/`：目标仓库缓存
- `autofix/worktrees/`：每个问题独立的 git worktree

运行数据不写入插件仓库。问题库路径可通过 `issueStorePath` 覆盖；`mirrorDir` / `worktreeRoot` 是保留字段，当前不会改变上述目录。
