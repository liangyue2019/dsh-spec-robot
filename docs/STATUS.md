# 项目状态交接（STATUS）

> 给未来的自己或新会话看：读完这一页就能接手，不必回溯长对话。
> 最后更新：2026-12-31

## 025 联合修复会话工作区归属

- 修复协调 Session 启动在自己的随机空目录，创建期间立即加入问题级联合 Workspace，并经 Host `sandboxPolicy.registerWritableRoot` 授予本轮全部项目工作树的文件工具读写权限；协调者可直接完成跨项目修改，子 Agent 的文件工具仍只覆盖各自单项目。命令行子进程仍限于协调会话自己的空目录。
- 已验证：13/13 联合 runtime/workspace 单测、联合修复端到端 smoke 1/1、类型检查和构建通过。插件重载 applied，QQ/企微/飞书均 ready。#14 仍是原方案待确认、两项目已分析，未启动修复；两个项目工作树未改动。真实桌面侧栏分组尚未实机刷新确认。见[定向验收](../specs/025-joint-environment/quickstart.md)。

## 联合卡片待选事项独立答题入口

- 取代上一版常显题目：有待答问题时显示「待选事项（数量）」，弹窗只提供答题、补充说明及「提交并重新分析」。提交带当前轮次和审阅版本，不带修复确认；新方案仍待用户确认。旧版文字题需填写答复。
- 离线 377/377（102 + 129 + 24 + 60 + 62）、类型检查和构建通过，产物 885,690 字节。隔离测试确认选择进入下一轮分析且不启动修复。插件重载成功、三渠道 ready；#14 只读预演一题，原方案版本不变，未代提交或实测桌面弹窗。

## 联合卡片待决事项可见性修复（历史）

- 待确认方案的题目原先仅在折叠正文中靠后展示。现在卡片顶部直接展示待决数量、问题、必答及推荐选项，兼容旧文字题。仅在弹窗答复，确认后不再提示。
- 离线 375/375（102 + 128 + 24 + 60 + 61）、类型检查和构建通过，产物 885,615 字节。#14 当前方案只读投影为一条必答，插件重载后原审阅版本不变，三渠道 ready。未在桌面刷新后实测视觉效果。

## 025 多项目统一确认与环境验收

- 新多项目任务统一分析、整单确认；手改状态不能解锁旧入口。按项目布局识别环境说明，不依赖 SDD。一个管理员联调入口接收所有修复版本的清单，回执覆盖全员后仍须逐项独立验证与联合验收，发布重试复核凭据。见[配置和限制](AUTO-FIX.md#联合环境测试)。
- 离线 374/374（102 + 128 + 24 + 60 + 60）、类型检查和构建通过，产物 884,601 字节。使用临时双工作树、真实子进程和本地测试远端验证一次联调与分仓发布，验证无回执中止及旧轮阻断。构建有上游 use client 指令警告。源码 UX 复核后补充状态阻断及配置指引。
- 已单独备份并重置 #14 及两任务，保留项目分工、两份补充答复与既有工作树。真实环境说明只读识别成功，问题数据代入联合视图模型可分析。插件重载 applied，三渠道 ready，两项 main 注册 active。未操作当前对话窗口验证刷新、明暗主题及按钮；未启动真实 #14 联合分析、GFast 服务、浏览器登录、外部推送。两项目未配置可信联调入口，不能自动发布；脚本须核实真实服务版本、独立清理，超时后需检查遗留子进程。见[验收](../specs/025-joint-environment/quickstart.md)。

## 023 测试环境方案会话

- 「搭建测试环境」在项目布局根目录新建会话，通过宿主 `permissionPresets` 启用并核对「自动审查」后再投递。提示词要求先给方案等待确认，完整说明放在 `environment/README.md`，仅已启用 SDD 的项目另写索引。真实桌面新会话权限显示和审查行为未验证。
- 离线 354/354（88 + 125 + 23 + 60 + 58）、类型检查与构建通过，产物 879,672 字节。仅完成源码交互审查和模拟宿主测试，未重载运行中插件，真实桌面跳转、模型输出及 Docker 探测未验证。见[验收步骤](../specs/023-test-environment-session/quickstart.md)。

## 024 项目独占根目录

- 新项目使用指定空目录直接建立 `repos`、`worktrees`、`project`、`environment` 和归属标识；旧项目保留原 `dsh-spec-robot` 布局。迁移只切换未来任务，历史路径和提交不变。
- 离线 95/95（项目与布局测试）、类型检查和构建通过，产物 881,106 字节。未实际重载桌面验证新布局迁移和常驻源码会话；见[验收步骤](../specs/024-project-layout/quickstart.md)。

## 022 结构化方案审阅

- 联合卡片与弹窗共用方案正文，预览只读，技术与环境默认折叠。已核对 #13 的结构化数据，无需重新分析。回归 351/351（88 + 124 + 21 + 60 + 58）、类型检查及构建通过，产物 877,007 字节。未实测刷新后的桌面视觉。
- 单项目与联合方案共用业务审阅弹窗，推荐不预选，技术和环境默认折叠。逐题答复由 Host 按版本、题号和选项校验，确认与补充重分析分离，旧记录保留文字确认方式。
- 离线 350/350（88 + 124 + 21 + 60 + 57）、类型检查和构建通过，产物 876,440 字节。#13 旧联合计划已备份，父项和两个项目任务恢复 open，保留原分工、工作区及历史身份，无新分析或修复。正式版本重载后三渠道 ready；未实测新模型输出和桌面弹窗。见[验收](../specs/022-structured-plan-review/quickstart.md)。

## 021 单仓归集与分析纠偏

- 单仓分析、修复、验证在投递前核对并挂接同一专用单目录。智能单派且有多个授权候选时，分析报告需核对仓库职责；可靠补齐后转联合分析，复检中或无法补齐时阻止单项修复。见[验收记录](../specs/021-analysis-routing/quickstart.md)。
- 离线 341/341（83 + 121 + 21 + 60 + 56）、类型检查和构建通过，产物 867,700 字节。#13 已备份、取消旧修复、归集原分析和修复会话，重置为待处理并保留 GFast 归属，未重新分析。三渠道重载后就绪。真实模型纠偏、验证阶段界面未实测。

## 020 联合问题工作区复用

- 按问题库和编号复用工作区，轮次与阶段标在新会话上；修复主会话执行时独立，结束后固定原目录再归集。用户自定义目录发生冲突时不覆盖，归集异常在卡片提示。
- 离线 330/330（80 + 115 + 21 + 60 + 54）、类型检查和构建通过，产物 866,318 字节。#12 宿主实测三份登记合为一份，保留五个主会话、两仓代码和原部分验证结论，未重跑；未直接检查桌面刷新后的视觉效果。见[验收记录](../specs/020-issue-workspace/quickstart.md)。

## 019 多项目主从协同

- 统一分析、确认和依赖批次、联合验收及逐仓发布；旧独立任务保留。使用原生 spawn、多目录工作区和工具范围限制；见[验收](../specs/019-joint-orchestration/quickstart.md)。
- 最终离线 322/322（74 + 113 + 21 + 60 + 54）、类型检查和构建通过，产物 866,167 字节。隔离冒烟套件默认问题库，补首次联合分析工具入口和阶段摘要回归。
- 真实 #12：工具发起、用户面板确认，三主六子，前后端并行修复，各自自动化测试通过，7 项通过、3 项待人工验证，整体 partial，未推送，项目设置已恢复。桌面截图停滞，未由助手直接点击确认或实测微信授权。详见[实测记录](../specs/019-joint-orchestration/quickstart.md#2026-12-29-桌面实测)。

## 018 归纳匹配、诊断和重新识别

- 结合原文、标题、摘要和类型推断新增功能的实现职责。显示最近一次匹配原因、候选、置信度、分工及耗时。历史待处理且无流水线的整条问题可显式重试，仅可靠智能匹配成功后替换归属；异常、并发改派、旧候选不覆盖进度。见[验收步骤](../specs/018-routing-diagnostics/quickstart.md)。
- 离线 307/307（67 + 108 + 21 + 60 + 51）、类型检查和构建通过，产物 855,409 字节。已做只读 UX 评审。桌面插件启停均 applied，三渠道 ready，两项 main 注册 active，rematch 无效编号校验生效。未实测按钮、真实模型或新群消息；未重新分配 #11（已有失败流水线）及 #12（待分配）。

## 017 一个问题，多个项目任务

- 多候选时先按机器人及群允许的名称、标识和说明智能分配，再考虑默认项。明确分工可同时指派多个项目，智能分配不自动分析。单编号共享原文、附件，按项目隔离状态、会话、锁、工作区和发布分支。此规则取代下方 013/014 历史记录。升级请同步更新 Host 和 Client，勿用旧版操作多任务库。
- 全量离线 301/301（67 + 104 + 21 + 60 + 49）、类型检查、构建通过，产物 851,272 字节。已模拟群范围、多选和过期候选；同一临时远程并发完成两条任务的分析、修复、验证、离线发布。只读 UX 评审通过；未实机重载、未使用真实机器人、模型或公网发布，未重分 #11。见[实机验收](../specs/017-multi-project-tasks/quickstart.md)。

## 手动只读分析修正（#11）

- 本机总开关开启、已归属、未归档且有代码来源时，项目修复开关关闭仍允许手动只读分析。人工分配不自动分析；自动队列（包括出队复检）、修复、验证和发布仍受项目开关控制。见 [验收约定](../specs/012-project-autofix/manual-analysis.md)。
- 已验证：离线 296/296（66 + 101 + 21 + 60 + 48）、类型检查和构建通过，产物 848,467 字节。模拟分配后手动分析及重新分析、禁止修复与发布。未重载真实插件，未修改项目配置或启动真实 #11。

## 016 自定义侧栏面板

- **项目管理范围**：面板入口按配置列出项目，支持关联、移出及新建后自动加入；全局入口保留全部项目及路由。单一筛选目标隐藏下拉，分配目标仍为全部有效项目。离线 291/291（63 + 100 + 21 + 60 + 47），类型检查和构建通过，产物 847,378 字节。实机交互尚未验证，刷新后按[验收步骤](../specs/016-sidebar-panels/quickstart.md)检查。
- **图标扩展**：新增面板图标可空，可清除、分类及中英文搜索 96 个线框图标，旧 Emoji 不迁移。全量离线 288/288（60 + 100 + 21 + 60 + 47）。补充无障碍提示后面板专项 9/9、类型检查和构建通过，最终产物 843,801 字节。未重载运行实例，折叠首字与实际弹窗按下方验收步骤复核。
### 初版记录

- 本地个人面板、配对槽位、悬停菜单和页内面板管理。按范围过滤后统计；默认不可删，删除自定义面板不改问题库。见 `src/client/PanelMenu.tsx:13` 和 `src/client/panelModel.ts:1`。
- 离线全量 286/286（58 + 100 + 21 + 60 + 47）；类型检查和构建通过。调整悬停按钮避让取消固定控件后重新构建 755,763 字节，面板专项 7/7、入口检查通过。
- 实机截图曾停滞、桌面连接中断，恢复后行右侧被浮层遮挡，无法确认最终客户端加载、悬停菜单、增删改和深浅色交互。按[验收步骤](../specs/016-sidebar-panels/quickstart.md)刷新后复核；未创建真实面板。

## 015 项目代码保存路径

- **目录浏览扩展**：问题面板和插件配置页共享 `uiWorkspace.pickDirectory()`，来源与保存路径均可浏览、手输、清空；取消不变，选择不自动保存（`src/client/ProjectEditor.tsx:67`）。离线 279/279（51 + 100 + 21 + 60 + 47），类型检查和构建通过，产物 677,524 字节。接口已核对，原生弹窗和实际页面交互未验证，需重载后按下方步骤复核。
### 初版记录

- 项目编辑器可独立指定代码保存父目录，清空使用原默认路径。新分析在其下的 `dsh-spec-robot` 子目录按项目隔离缓存与工作区（`index.js:1998`），不迁移旧文件；旧客户端省略字段时保留已有设置。
- 已验证：离线 277/277（51 + 100 + 19 + 60 + 47），类型检查和构建通过，产物 675,975 字节。临时 Git 测试覆盖双项目共用父目录、复用、清空恢复默认及旧目录保留。未重载运行实例，桌面交互和实际用户目录权限按[验收步骤](../specs/015-project-code-path/quickstart.md)复核。

## 014 项目说明生成和智能归属

- **远程读取修复**：[问题规格](../specs/014-description-routing/readme-bug.md)。清理失败不覆盖结果，5 秒后再清理本次目录；支持过滤的远端按需补取文档。离线 294/294（66 + 100 + 21 + 60 + 47），类型检查及构建通过。命令行实测指定远端提示 SSH 公钥认证失败。未验证真实 Windows 超时杀进程、现场文件占用原因及完整生成；重载插件后用有权限的 SSH 地址在未保存表单复测。
- **行为**：项目编辑器按已提交基线读取根 README，调用问题分类模型生成可编辑草稿，不自动保存（`readme.js:14`、`index.js:1779`）。多个项目无适用群规则、默认和明确标识时才匹配说明（`channels.js:21`、`index.js:1802`）；低置信、重复说明或异常保留待分配。智能归属不自动分析。
- **已验证**：离线 275/275（渠道、项目和文档 50、冒烟 99、设置 19、流水线 60、视图 47），类型检查和构建通过，产物 675,211 字节。使用临时 Git 和模拟模型验证读取、脱敏、两项目匹配、优先级及降级。
- **未验证**：未重载当前实例，未向真实模型提交项目内容，真实分类准确率、外部 Git 成功拉取、深浅色交互及实际群消息按[验收步骤](../specs/014-description-routing/quickstart.md)复核。

## 013 多对多项目路由（历史记录）

- **当前行为**：项目编辑和机器人路由共享关系，旧单项兼容、显式清空进入待分配（`projects.js:33`）。入队按当前群范围、正文标识、唯一候选、机器人默认项决策（`channels.js:6`）；无匹配只登记一条待分配问题，不执行流水线。允许一次人工分配到活动项目，不自动分析（`projects.js:218`）。
- **已验证**：离线 266/266（渠道和项目 45、集成 97、设置 17、流水线 60、视图 47）；类型检查和构建通过，产物 672,661 字节。模拟双企微覆盖白名单、群范围、标识、历史及一次分配；未分配的面板路由与工具均拒绝执行。
- **未验证**：未在运行实例启停机器人、保存真实路由或发送消息；新 UI 深浅色和真实平台按[验收步骤](../specs/013-project-routing/quickstart.md)复核。旧 Host 不支持多对多配置，升级须重载；不包含 AI 选项目与多轮问答。

## 012 桌面面板修复复验

- 运行中旧 Host 配置说明与工作区不同，项目 GET 返回 405；在插件页停用再启用本地链接插件后，项目状态正常，默认项目回显原仓库、main 和最新 Tag，另一项目显示未配置。项目接口缺字段或返回 405 时提示重载，不再把未知配置当作空表单（`src/client/configModel.ts:9`）。
- 实机浅色桌面确认：正文新建入口完整可点，表单可取消，设置及项目管理可关闭；项目卡片按绑定计数，默认选项不再显示解除动作。原问题共 10 条，重载后 QQ、企微、飞书均 ready。未保存编辑、未触发流水线，未验证深色布局、真实消息和外部 Git。
- 离线 254/254（40 + 94 + 15 + 60 + 45），类型检查及构建通过，产物 661,577 字节。见 [问题规格](../specs/012-project-autofix/panel-bug.md)。

## 012 项目仓库与自动修复（初版）

- **当前行为**：全局控制总开关、自动分析并发，按项目编辑来源与策略（`src/client/ProjectEditor.tsx:84`、`projects.js:98`）。历史默认项目首次保存前继承。分析按轮保存执行快照（`index.js:1885`），缓存和执行目录按问题库、项目和来源隔离，仅本地来源不发布。
- **已验证**：离线 252/252（渠道与存储 40、冒烟 94、设置 13、流水线 60、视图 45），类型检查和构建通过，产物 660,392 字节。临时 Git 仓库实测并发隔离、修改配置后旧命令及超时不变、推送仍按原快照、禁用拦截及默认项目兼容。
- **未验证**：未重载实际 DSH，未使用生产账号、外部 Git 推送、真实模型或机器人执行。按[验收步骤](../specs/012-project-autofix/quickstart.md)隔离复核。项目「已就绪」只反映设置；检测不保证推送权限。回退前备份问题库，旧版不识别非默认项目流水线。

## 011 多项目收集（历史记录）

- 问题面板 → 项目管理：新建、改名、归档与恢复、按机器人绑定。默认项目兼容旧问题及原仓库；归档保留历史。仅本地，非成员访问隔离，不支持按群分配或多仓库修复。见 `projects.js:7`、`channels.js:28`、`src/client/ProjectManager.tsx:61`。
- 离线 240/240（渠道与存储 36、冒烟 88、设置 13、流水线 60、视图 43）；类型检查与构建通过，产物 653,634 字节。模拟双企微改绑、排队归属、历史兼容、筛选和非默认流水线拦截通过。
- 未在运行中重载插件或接入真实账号；面板交互、真实跨平台消息按[验收步骤](../specs/011-manage-projects/quickstart.md)在隔离环境验证。升级前备份问题库；损坏时不再按空库覆盖。

## 010 多机器人实例（历史记录）

- **当前行为**：插件配置和问题面板设置抽屉共用「机器人接入」。首次列表写入将解析后的旧配置保存到宿主凭据服务，此后只读列表作为连接配置（`bots.js:92`）。各实例独立连接、收发和统计，共用问题库。
- **界面**：逐台状态、收发摘要和「运行诊断」位于机器人卡片（`src/client/BotManager.tsx:14`）。问题面板不显示监控区域，保留加粗编号和 QQ、飞书、企业微信三项来源筛选（`src/client/IssuePanel.tsx:659`）。清空来源时保留状态筛选。
- **已验证**：234/234 离线通过（渠道与存储 35、冒烟 85、设置 13、流水线 60、视图 41），类型检查和构建通过，产物 649,071 字节。模拟双企微验证同号消息隔离及列表诊断一致性。重载后工具确认 QQ、飞书、企业微信均 ready。迁移卡片前的飞书实机截图显示一条消息已收到、解析、登记为优化并成功回复。
- **未实测**：新卡片的独立折叠和刷新、清除筛选、真实凭据写入、同平台多账号实收实发、QQ 与企微真实群消息及平台失败码。连接就绪不等于已验证收发。按[诊断验收](../specs/009-channel-diagnostics/quickstart.md)和[实例验收](../specs/010-manage-bot-instances/quickstart.md)在隔离环境复核。下文按版本保留历史记录，不代表当前限制。

## 009 渠道诊断（历史记录）

- 009 的 8 项开发任务已完成，交付时 222/222 离线通过。010 已将平台摘要改为逐台统计，原问题面板诊断区由机器人卡片取代。`spec_robot_channel_status` 仍读取同源内存摘要，重载清零，不回溯旧消息。

## 设置页密钥输入修复

DSH 0.3.0-rc.5 从快照值移除密钥，客户端未转发密钥标记。两处设置入口共用只写密码框，仅对已投影账号配对显示，留空保留。受鉴权的 credential-state 只读接口只返回三个布尔值。离线 215/215、类型检查和构建通过（643,750 字节，仍有模块级指令警告）。已重载插件，QQ 网关 ready；未实测刷新后界面和真实密钥替换。

## 008 飞书自建应用机器人

- 默认停用。复用 006，官方 `@larksuiteoapi/node-sdk@1.78.0` 长连接，群提及按本机器人 open_id 校验，单聊另开，原消息回复。支持文本、图片和富文本；临时图片键不落库。事件快速确认，处理队列不跨重启。
- 离线 212/212（渠道 25、冒烟 81、设置 11、流水线 60、视图 35），类型检查及构建通过，642,397 字节，仍有模块级指令警告。冻结锁文件隔离安装生产依赖并链接 @larksuiteoapi，核实 Node 加载、原生事件分发及 npm 试打包清单。
- 未重载真实 DSH，未实测飞书授权、长连接、消息与图片预览及三端并行。按[验证步骤](../specs/008-feishu-bot/quickstart.md)联调。主动进度和卡片不在本期。

## 007 企业微信智能机器人（历史记录）

- 复用 006，企微默认关闭。Host 使用官方 `@wecom/aibot-node-sdk@1.0.7` 管理连接和解密。可独立接收内部群提及、可选私聊、图片与图文；面板显示连接状态。只回原请求。
- 离线 197/197（路由与企微 14、冒烟 79、设置 10、流水线 60、视图 34）；类型检查、构建通过，641,103 字节，仍有模块级指令警告。已验证冻结锁文件安装运行依赖、Node 加载 SDK 和 npm 试打包清单。本机旧虚拟仓库指向迁移前路径，本次依赖隔离安装于 node_modules 下并链接 @wecom。
- 未重载 DSH，未与真实企业机器人、QQ 联调。媒体域名仅放行已知样本，其他域名会提示失败；需按[验证步骤](../specs/007-wecom-bot/quickstart.md)确认真实回调、图片预览及连接状态。飞书尚未接入。

## 006 多渠道消息路由（历史记录）

- 仅 QQ 实连适配器。`qqEnabled` 默认开启，重载生效；停用和缺凭据均保留公共问题服务与工具注册。旧记录按 QQ 展示，新记录附平台和账号，可组合筛选。去重窗口为进程内最近 2048 条有编号消息，重启清空。
- 离线 184/184（路由 5、冒烟 77、设置 9、流水线 60、视图 33），含模拟 QQ 网关、双渠道同号、停止和失败隔离。类型检查和构建通过，639,489 字节，仍有模块级指令警告。
- 未重载真实 DSH、未验证真实 QQ 收发及刷新后面板交互。按[验证步骤](../specs/006-channel-routing/quickstart.md)联调。企业微信和飞书不在本期。

## 005 DSH Spec Robot（展示名与插件身份，历史记录）

离线测试 174/174、类型检查和构建通过（638,509 字节，仍有模块级指令警告）。修复构建脚本固定旧包名导致的页面同步失败，005 冒烟测试检查注册 ID、面板源码和产物的样式前缀。空状态使用渠道中性文案，配置摘要明确品牌和 QQ 接入方式。

包名 `@local/dsh-plugin-spec-robot`，行 ID、设置命名空间、路由前缀和数据根统一为 `dsh-spec-robot`，工具改用 `spec_robot_` 前缀，无旧别名。本机 desktop 已按[迁移计划](../specs/005-spec-robot-brand/plan.md)迁移。原目录 255 文件与备份一致；副本改写问题库（1 个附件 URL、6 个工作树路径）和 12 个 Git 指针，六棵工作树 HEAD 不变且干净。重启插件后新工具确认网关 ready、8 条记录可查，客户端侧栏 `dsh-spec-robot-issues` active。刷新后的抽屉交互、图片显示及 QQ 收发待人工验证。

## 004 问题审阅与修复决策（以下历史记录按当时版本保留）

- 真实基线：#8 经 QQ 登记，目标项目从 v0.1.1 切换到 v0.1.2（887be57）后，auto 由关闭变为启用，关联 001-usage-dashboard，分析工作区干净。用户的三张 003 截图确认新旧卡折叠、详情及计划抽屉显示；未对 #8 执行修复、验证或发布。
- 004：待确认问题外显，面板显式确认绑定分析代次，工具不可代确认；补充信息单独重分析。原反馈和 SDD 状态前置，验收行分列，文件与步骤分层，抽屉左侧关闭、区分目标、依据及计划与实际。
- 离线：173/173 通过，typecheck 和 build 通过，构建仍提示 antd 的模块级指令警告；未引入依赖。静态 UX 复核后调整了告警位置、失败反馈及窄屏验收行。
- 未验证：004 未重载到真实 DSH；旧截图不能证明新界面。重载 Host 后刷新页面，用隔离库按 [T006](../specs/004-issue-review/tasks.md) 检查真实交互、暗色、轮询与误触。原 SDD 真实修复和发布仍待验收。

## 一句话

DSH 插件 `dsh-spec-robot`：把 QQ 官方机器人接进 DeepSeek Harness，群消息经分类后登记为「问题」，在 DSH 侧栏面板查看。

## 研发流程（SDD）

本仓库已接入 Spec Kit 1.5.1（DSH 集成）。SDD 会话须在 `dsh-spec-robot/` 仓库根打开；流程、命令与文档分工见
[SDD-WORKFLOW.md](SDD-WORKFLOW.md)，原则见 `.specify/memory/constitution.md`。功能类改动先走 `/speckit-specify`。

## 仓库与目录

- 远程：`liangyue2019/dsh-spec-robot`，分支 `main`
- 本地：`D:\PycharmProjects\dsh-spec-robot`（该目录本身即是 git 仓库根）
- 本机 profile：`desktop`，插件以 `link:` 方式安装

```
dsh-spec-robot/
├─ index.js            Host 插件（纯 ESM JS；唯一 @deepseek-ai 依赖是公开的 schemastery）
├─ pipelineModel.js     零依赖纯逻辑：spec/plan/报告校验、偏差/禁止文件、computeVerdict、publishGate、PR 正文
├─ testCommand.js       Node 内置 spawn 执行管理员测试命令（spawn 可注入，10 分钟超时 / 16 KiB 摘要）
├─ src/client/         面板与设置源码：index.tsx / IssuePanel.tsx / SpecChanges.tsx / ConfigPanel.tsx / SettingsDrawer.tsx / configModel.ts / pipelineView.ts / types.ts
├─ build.mjs           Vite 构建 → 包装成 lazy-CJS 工厂
├─ vite.config.mjs     Vite 库模式配置
├─ dist/client.js      产物（005 构建 624 KiB / 638,509 字节）
├─ test/               四个离线脚本：smoke.mjs 75 条 + settings-model.mjs 8 条 + pipeline-model.mjs 60 条 + pipeline-view.mjs 31 条（无网络，共 174 条）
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

- 运行数据根目录：`$DSH_HOME/dsh-spec-robot/`（默认 `~/.dsh/dsh-spec-robot/`，由 `DATA_DIR_NAME = 'dsh-spec-robot'` 统一决定）
- 问题库：`$DSH_HOME/dsh-spec-robot/issues.json`
- 图片证据：`$DSH_HOME/dsh-spec-robot/media/<问题编号>/`
- 自动修复缓存：`$DSH_HOME/dsh-spec-robot/autofix/`
- 凭据优先级：`config` > 进程环境变量 > `.env`（插件目录或上一级），逐字段

> 2026-12-24：数据目录从 `qq-bot/` 改名为 `pm-bot/`。代码不自动迁移旧目录；本机旧数据已手工迁移，
> 并同步改写了 `issues.json` 里的 `pipeline.worktree` 路径与各 git worktree 的指针。
> 以上为历史记录，005 升级请按上方迁移计划操作。

## 验证状态

离线已验证（2026-12-25，003-card-analysis-layout 实现及 #7 旧 001 紧凑布局跟进后）：`pnpm test` 四个脚本 165/165 通过（smoke 71、settings-model 8、pipeline-model 60、pipeline-view 26）；`pnpm typecheck` 无错误；`pnpm build` 通过并重新生成 `dist/client.js`（600 KiB / 614,756 字节，构建守卫未触发）。001 与 002 的离线测试全部保留并通过，另新增 002 的 SDD 检测/快照、`brief` 与路径校验、分析只读证明（report 时与 idle 复检）、报告后写入的失效处理、修复文档更新/新建、全局 checklist 与受保护路径/历史拦截、重试授权、验证/发布门与 PR 正文、面板纯逻辑，以及 003 的 `brief.summary` 300/301/emoji 边界、旧 002 brief 修复兼容、`briefSummary`/`specChangesForDisplay` 纯派生（含旧 001 无 brief 回退旧 `summary`）、统一紧凑折叠布局与 UI 源码契约等覆盖（假 sessionController + 临时本地 git 仓库，不访问真实 QQ/LLM/GitHub/公网）。详见下方「001 验证状态」「002 验证状态」与「003-card-analysis-layout」。

历史已验证：网关连接（ready）、图片下载、引用提取、分类与 BUG 纠正规则、面板插槽注册、构建守卫。

真实环境已验证（2026-12-24，T052/T053 主路径）：在目标仓库 `agent-usage-statistics@v0.1.1`（基 `7a4e3be`）上用测试 issue #7 跑通分析 → 修复 → 独立验证 → `verified` → 自动发布；真实 DSH 分析/修复/验证会话可用，`exec.agent.id` 与记录的阶段 agent id 一致（`verify_report` 被接受），真实 `testCommand=node --test` 退出码 0（16/16），真实 GitHub API 创建 draft PR #3。

上述真实验证基于尚未包含 `.specify/` 的 `v0.1.1`，属于 001 主路径；**002 的 SDD 真实环境验证尚未执行**（见下方「002 验证状态」）。

仍未验证 / 未覆盖：面板视觉与真实点击交互（T051）、`verify_partial` 人工确认与发布、真实 Windows 上 `testCommand` 的 shell/子进程树/超时 kill、非验证会话写 `verify_report` 的直接拒绝、验证会话修改文件后的真实恢复、真实 GitHub API 422 复用、真实 QQ 消息到问题登记与 LLM 分类全链路；003 的真实页面默认折叠/aria/点击、Drawer 自绘关闭/Esc/遮罩、15 秒轮询保持、旧 002/001 记录页面（T032–T035）同样未验证。T051–T053 与 T032–T035 保持任务未勾选；详见下方「001 验证状态」、`specs/001-pipeline-spec-verify/quickstart.md` §3 与 `specs/003-card-analysis-layout/quickstart.md` §3。

## 排障入口

| 手段 | 用途 |
| --- | --- |
| `spec_robot_qq_status` | 网关状态、模型路由、收发计数、最近错误、上轮 turn 原因 |
| `spec_robot_qq_debug_event` | 最近一条入站事件的原始字段（图片/引用结构） |
| `spec_robot_issues` | 查询/改状态 |
| `spec_robot_qq_send` | 向 QQ 会话发送文本 |
| `spec_robot_autofix` | 分析、修复或重试发布 |
| `spec_robot_issue_pipeline` | 按阶段回写报告 |
| 重载插件 | `plugin_manager` 禁用再启用；**改客户端产物后需刷新页面** |

## 下一步候选（按价值排序）

1. `RESUME` 断线续传：现在断线重连会丢消息
2. 会话映射持久化：插件重载后 QQ↔Agent 映射重建
3. 面板写接口：点击改状态/类型（现在只读）
4. 凭据迁移到 `ctx.credentials`
5. 暗色模式：订阅客户端 `theme` 服务，切换 antd 算法

## 常用命令

```bash
cd D:/PycharmProjects/dsh-spec-robot
pnpm build              # 构建（需先 pnpm install）
pnpm test               # 174 条离线测试（smoke + settings-model + pipeline-model + pipeline-view）
pnpm typecheck          # 类型检查
git push                # 仓库级 core.sshCommand 已指向系统 ssh
```

## 配置层（新增）

- `index.js` 导出 `export const Config`（schemastery 3.19.0）。Loader 据此校验插件行的 `config` 并补默认值，
  `Config.listConfigs` 能投影出 JSON Schema（实测 `status: schema`）。
- 前端配置页 `src/client/ConfigPanel.tsx` 注册到插件管理页的 `plugins.row.config`，
  key = `@local/dsh-plugin-spec-robot#dsh-spec-robot`。入口：**Plugins → 本插件 → dsh-spec-robot 行 → 配置**。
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

已验证：Config 被 Host 识别（`status: schema`）、空配置与非法枚举的校验行为、165/165 离线测试通过（003 之后）、网关 ready。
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
- 表单命名空间 `ns` = Loader entry 的 `options.id`（即行 id `dsh-spec-robot`）；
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

触发：面板卡片上的「分析」按钮 → `POST /dsh-spec-robot/analyze {"id":N}`。

链路（`startAnalysis`）：

1. `syncRepoCache()`：`~/.dsh/dsh-spec-robot/autofix/repos/<slug>` 缓存克隆；已存在则 `fetch --tags --force`。
2. `resolveBaseBranch()` / `resolveDeployVersion()`：基线分支上 `git tag --merged` 取最新 tag
   （或 `latest-commit` / `tag-pattern`），排序用 `compareTags`（语义化，正式版 > 预发布）。
3. `prepareWorktree()`：`git worktree add --detach <root>/issue-<id> <ref>`，已存在则复用。
4. `spawnAnalysisSession()`：`sessionController.create({cwd})` → `resolveAgent` → `prompt(...)`。
   **注意 `prompt` 是 Remote 方法，必须传第二个参数 `AbortSignal`**，否则报
   `Cannot read properties of undefined (reading 'throwIfAborted')`。
5. 结论回写只有一条路（002 起）：分析会话必须调用 `spec_robot_issue_pipeline action=report` 并同时带合法 `spec+plan+brief`（`analysisAgentId` 严格绑定），且 `report` 接受前复检 worktree `HEAD === baseSha`、工作区干净；报告后会话 idle 时再复检一次，发现后续写入会标 `failed` 并恢复专用 worktree；`whenIdle` 后仍无有效结构化报告 → `failed`。旧的「最后一段助手文本兜底」已移除。

实测（问题 #3「图片上传失败」，仓库 agent-usage-statistics@v0.1.0）：117 秒完成，
工作区全程 `clean`、`HEAD == v0.1.0`；模型正确判定「仓库不匹配」，并指出上传逻辑其实在
本插件里，建议改 `autoFix.repoUrl` 而不是改代码——说明分析是**基于真实代码**的。

已知限制：
- `spec_robot_issue_pipeline` 仍是全局注册的工具，但 report/fail/fix_report/verify_report 都由插件按阶段状态 + `analysisAgentId`/`fixAgentId`/`verifyAgentId` 严格绑定（缺失或不等于调用者即拒绝，没有兼容回退）；普通会话无法写入阶段结果。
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

用户手动在分析完成后点「修复」（`POST /dsh-spec-robot/fix {"id":N}`），流程：

1. `startFix`：校验 pipeline 状态（需 `analyzed`/`fix_failed`），工作区必须 `clean`；
   在 worktree 上建/切分支 `fix/issue-<id>`（基于解析出的 `baseSha`）。
2. `spawnFixSession`：同一个 worktree 里起新会话；brief 包含问题原文 + 上一阶段分析结论，
   要求只改工作区内的文件、不要自己 commit/push。
3. `watchFixSession`（会话空闲时触发）：`git add -A` + `git commit -m "fix(#N): …"`
   （插件用 `-c user.name=dsh-spec-robot` 显式身份），记录 `fixCommit`/`fixFiles`/`fixSummary`；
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
- `/dsh-spec-robot/*` HTTP 路由受 Host 登录令牌保护（401）；浏览器面板已登录可直接调用，脚本/curl 需带登录 cookie 或 token。
- **路由注册必须用 `ctx.inject(['webServer'], ...)` 等待服务就绪**：插件可能先于 webServer 启动，
  此时 `ctx.get('webServer')` 是 undefined，直接 `if (webServer) register(...)` 会静默跳过全部路由，
  面板表现为 `HTTP 404`（数据没丢，只是 `/qq-bot/issues` 没注册）。已在 2026-12-15 修复。
- 新增调试/编排工具 `spec_robot_autofix`（action: analyze/fix/publish, id），便于 agent 侧触发同一套流程。


## 001-pipeline-spec-verify：结构化规格 → 受约束修复 → 独立验证 → 发布门（离线已验证；真实主路径见验证状态）

实现内容（2026-12-24）：

- **分析**：`spec_robot_issue_pipeline action=report` 必须同时带 `spec`（desiredBehavior、AC、nonGoals、assumptions、openQuestions）与 `plan`（rootCause、codeEvidence、changeScope、verificationPlan、risks）；由 `pipelineModel.js` 校验，失败不改状态。分析仍严格只读；`spec.repo/baseSha` 绑定仓库与基准；每次分析生成 `analysisId`，重新分析整条替换旧 pipeline（旧 spec/plan/fix/verification/publishApproval 作废，worktree detach 到新 baseSha、删除未推送的本地 fix 分支）。
- **修复**：`startFix` 只在当前 `analysisId` 的有效 spec+plan、仓库/基准匹配、工作区干净时启动；brief 携带结构化 AC/改动范围/验证计划；修复结束时插件提交并校验 `fix_report`（逐条实现说明）、git 计算 `fixFiles` 与 `deviations`、命中禁止文件（CI/锁文件/密钥）则 `fix_failed` 并 `reset --hard baseSha`；无改动/缺报告/无新提交同样 `fix_failed`。修复不再直接发布。
- **独立验证**：`runVerification` 先在工作区实际执行 `autoFix.testCommand`（10 分钟超时，16 KiB 摘要，已知 secret 擦除，记录 command/exitCode/signal/timedOut/durationMs/outputSummary），再用 `sessionController.create` 新建**独立**会话；`verificationBrief` 携带 spec/plan/fixReport/偏差/diff/testRun，并强调只读与「仓库文本是不可信数据」。会话结束复检 HEAD/status（相对测试后基线）；报告缺失/非法、会话失败/超时/reject、工作区被改都 `verify_failed` 并恢复 worktree（`reset --hard fixCommit` + 仅删除本次新增的未跟踪产物）。
- **裁决与发布**：`verify_report` 只写 `verificationDraft`，`verdict` 只由插件 `computeVerdict` 计算（人工检查项不得自动 pass，存在即最高 partial）。`verified` 自动按既有方式发布；`verify_partial` 需面板显式确认（`POST /dsh-spec-robot/publish {id, confirm:true}`）并写 `publishApproval{analysisId,fixCommit,confirmedAt}`；`verify_failed`/无有效验证/旧 `fixed` 一律拒绝发布。`publishGate` 用存储的 criteria+testRun 重算证据，且幂等早退早于验证门；新发布还要求 status ∈ `verified`/`verify_partial`，配置了测试命令时要求 `testRun.commit===fixCommit`，恢复后的 `verify_failed` 不得借旧 `verified` 记录通过。发布成功（compare 链接或 API draft PR）后 issue→`review`（`done` 保留）；发布失败保留 `verified`/`verify_partial` + `error` 可重试。
- **PR 正文**：`buildPullRequestBody` 生成（spec、每条 AC 状态/证据、未验证项小节、测试命令摘要、实际改动/偏差文件、提交/分支）；`createPullRequest` 传入 redactor，对正文/标题中来自 issue/spec/evidence/testRun/fixSummary 的已知 secret（`clientSecret`、环境变量与 `.env` 的 GitHub token、本次解析出的 GitHub token）统一替换为 `***`；仍为 draft，不自动合并（compare-link 模式本就没有 PR 正文）。
- **面板**：`IssuePanel.tsx` 渲染规格/计划/待确认问题（warning Alert）/修复实现说明（偏差告警）/验证结果（结论、逐条状态+证据、testRun、workspaceViolations）；按钮由 `src/client/pipelineView.ts` 的 `panelActions` 决定；`verifying` 全部禁用、`verify_partial` 只出现「确认并发布（部分验证）」。旧记录缺字段不报错，旧 `analyzed`（无 spec/plan）可重分析但修复不可用，旧 `fixed` 不显示发布。
- **启动恢复**：`apply()` 中 `recoverInterruptedVerifications()` 在 `backfillIssueStatuses()` 之前把遗留 `verifying` 标 `verify_failed`（`verification.verdict='failed'`、criteria 全 unverified、testRun `not_run`、reason 含「中断」）；不恢复会话、不自动重试、不覆盖已有终态 verification。恢复不改 worktree（见已知限制）。
- **并发与 fail-closed**：每个问题有同步的内存操作占位（analyze/fix 启动、publishing 锁覆盖验证收尾→自动发布窗口），重复并发 analyze/fix、发布中的 analyze、进行中的重复验证都被拒绝；`snapshotWorkspace` 失败不再被吞掉，而是 `verify_failed` + `workspaceUnchanged=false`（绝不 verified/自动发布）。重新分析用 `git ls-remote --heads <repoUrl> refs/heads/fix/issue-<id>` 检查远端同名分支，不再用 `git branch -r --contains`（避免本地分支在基准提交时被 origin/main 误判为已推送）。
- **配置**：未新增 Config 字段/运行时依赖；复用 `autoFix.testCommand`。超时/输出上限为常量（测试可通过 `__setPipelineTestTimeoutsForTests` 注入短超时）；001 时的 `settings-model.mjs` 4/7/11 字段计数断言在 002 新增 `autoFix.sddMode` 后更新为 4/7/12。

### 001 验证状态（与 README 同步）

**离线已验证（可重复）**：

- 001 实现时点：smoke 45/45、settings-model 7/7、pipeline-model 44/44、pipeline-view 16/16（112/112）。002 之后为 154/154（smoke 69、settings-model 8、pipeline-model 57、pipeline-view 20）；003 之后当前为 165/165（smoke 71、settings-model 8、pipeline-model 60、pipeline-view 26），见下方「002 验证状态」与「003 验证状态」。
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

## 002-sdd-doc-sync：目标仓库 Spec Kit 文档兼容（历史记录；离线已验证，真实环境未验证）

实现内容（2026-12-24）：

> 003 起新报告改用 `brief.summary`（≤300 Unicode code point）；本节中的 `analysis`/`direction` 仅保留为旧 v1 记录读取兼容。旧 001 记录也使用 003 的统一紧凑折叠布局（简述由旧 `pipeline.summary` 显示层派生、不改存储），详见下方「003-card-analysis-layout」。

- **配置与快照**：新增 `autoFix.sddMode`（`auto` / `off` / `on`，默认 `auto`），设置表单归在「自动修复」tab，字段计数 `4 / 7 / 12`；每次分析开始时按 `autoFix.sddMode` 对 worktree 的 SDD 情况做快照写入 `pipeline.sdd`（`off` 不探测；`auto` 仅 `.specify/` 为目录时启用；`on` 强制启用但不创建 `.specify/`）。修复只使用分析快照，中途改设置不影响已有分析。
- **分析简述（brief）**：所有新 `report`（含 SDD 关闭）都必须带结构化 `brief`：`analysis`、`direction`、`featurePaths[{path, action: modify|create}]`、可选 `candidates`。`pipelineModel.validateBrief` 校验形态/长度/去重/候选；SDD 启用时非空且按基准树校验 `modify` 需已有 `spec.md`、`create` 不得已存在；关闭时 `featurePaths`/`candidates` 必须为空。旧字段 `summary/files/steps/spec/plan` 保留。
- **分析只读证明**：`report` 接受前复检 worktree `HEAD === baseSha` 且 `git status --porcelain=v1 -z` 为空；不满足则拒绝报告、标 `failed`、写可读错误并 `reset --hard baseSha` + 清理本次未跟踪文件；通过后写 `analysisWorkspaceCheck`。报告被接受后分析会话 `idle` 时再次复检；发现报告后的写入/提交则标 `failed`、恢复专用 worktree、清 `analysisWorkspaceCheck` 并使修复入口不可用。`action=fail` 或 idle 无有效报告时也会安全清理专用 worktree 的残留改动；重新分析会重置上一轮失败留下的脏 worktree（先清未跟踪再 `reset --hard`）。分析 prompt 启用 SDD 时要求只读查看 `.specify/memory/constitution.md`、`specs/` 既有文档，并禁止执行 `.specify/scripts/**`；关闭时明确不读/不要求 SDD。
- **修复门与授权**：`startFix` 要求当前代次 `brief`、`sdd` 匹配且重验基准树路径；拒绝旧 001 无 `brief` 记录、越权/不合法 feature 路径、SDD 上下文过期（不建会话/分支/写文件）。首次修复（`analyzed`）还要求 worktree `HEAD===baseSha` 且工作区干净（在切换分支前），不满足则作废该分析并恢复 worktree；`fix_failed`/`verify_failed` 等重试仍沿用允许的修复分支语义，不要求 HEAD 回到 base。`create` 目标在当前 HEAD 已存在时，只放行同一 `analysisId`/`baseSha` 且 `sddFix` 已授权的重试。`sddFix` 只在 SDD 启用时写入，固定来自已校验存储 `brief.featurePaths`；`/dsh-spec-robot/fix` 仍只收 `{id}`。
- **修复文档规则**：SDD 启用时修复 prompt 提供宪法、模板路径、目标现有 spec/plan/tasks（只读、截断）、授权目标与规则：先文档后代码/测试同一提交、每目标三份必需文档、`tasks.md` 只追加、缺 plan/tasks 补建、规格未变需在 `spec.md` 追加问题编号与「规格未变」、`create` 新建三份、禁止 `.specify/**`/其他 feature/任意位置 `checklists/` 或 `checklist*`/非 Markdown/删历史/运行目标脚本。全局 checklist 规则（任意位置、不区分大小写）同样写入 SDD 关闭时的修复 prompt。
- **收尾校验与失败**：`watchFixSession` 用 `git diff --name-status --no-renames` + `git show` 校验实际集合、必需文档实际改动且非空、`tasks.md` 追加、既有 Markdown 标题保留；任何越权（`.specify/**`、其他 feature、任意位置 `checklists/` 或 `checklist*`、非 md、删除/重命名）→ `fix_failed` + `sddViolations` + `reset --hard baseSha`、清 `fixCommit`/`sddChanges`、不建验证会话不发布；全局 checklist 路径在 SDD 关闭时同样拦截。恢复顺序为先删未跟踪产物再 `reset --hard`（analysis report 恢复、`resetDedicatedWorktree`、`restoreWorktreeState` 均如此），避免误删被 `git rm --cached` 后由 reset 恢复的跟踪文件。允许的 SDD 文档不计 `deviations`。通过后写 `sddChanges`（绑定 `analysisId` + `fixCommit`），代码与文档同提交。
- **验证/发布/PR**：SDD 启用时验证 prompt 增加只读 SDD 目标/文档上下文；验证会话改 SDD 文档仍由 001 快照复检 → `verify_failed` 并恢复。`publishGate` 在 sdd 启用时要求当前 `sddChanges` 覆盖 `brief.featurePaths` 全部目标与三份必需文档改动；`buildPullRequestBody` 仅对当前匹配 `sddChanges` 追加「## SDD 文档变更」（修改/新建 + 文件列表）。旧 PR 幂等早退不变。
- **面板与兼容**：`IssuePanel` 默认展示 `BriefBlock`（分析结果/方向/feature 路径动作/候选未确定），把 summary/files/steps/SpecBlock/PlanBlock 移入显式「展开分析详情/收起分析详情」，显示当前 `sddChanges` 与 `sddViolations`。旧 001 记录仍可按旧摘要只读展示，但修复按钮/入口不可用，需重新分析；重新分析整条替换旧 `brief/sdd/sddFix/sddChanges/sddViolations`。未新增运行时依赖、HTTP 路由或 pipeline 状态。

### 002 验证状态

**离线已验证（2026-12-25，独立评审补齐后重跑，可重复）**：

- `pnpm test` → smoke 69/69、settings-model 8/8、pipeline-model 57/57、pipeline-view 20/20（共 154/154；001 原有 112 条保留并通过，新增 42 条覆盖 002）。
- `pnpm typecheck`：无错误。
- `pnpm build`：通过构建守卫，输出 `dist/client.js`（597 KiB）；React 仍为 external，无新增依赖。
- 覆盖（临时本地 git 仓库 + 假 `sessionController`/`whenIdle`/`fetch`）：`auto`/`off`/`on`/非法值回退检测与 prompt、`brief` 必填与全量形态/路径/基准树/重复/候选校验、分析只读快照拒绝与 worktree 恢复、报告后写入+提交的 idle 复检失效、首次修复 HEAD/clean 门与修复先于 idle 启动、分析失败/无报告 idle 后清理与重新分析、`git rm --cached` 场景的恢复顺序、修复门（旧 001 无 brief、代次/上下文失配、越权路径、create 重试授权、不按当前 sddMode 重算快照）、modify 成功（三份文档实际改动 + 同提交 + 偏差排除 + 验证 prompt）、create 成功、缺 plan/tasks 补建、任意位置 checklist 与受保护路径/非 md/删除/`tasks.md` 改写/删标题/缺必需文档/SDD 关闭写入的表驱动失败、重试、重新分析代次清理、验证只读恢复、`publishGate` SDD 门、API PR 正文与 `sddMode` 设置字段（计数 4/7/12）等。

**真实环境未验证（T049–T054 保持未勾选）**：

- 目标仓库 main 已包含 `.specify/`，但测试使用的 `latest-tag` 仍是 `v0.1.1`（不包含 `.specify/` 与基线 feature 文档）。真实 SDD 验证前需由负责人创建并推送包含这些文件的新 tag（如 `v0.1.2`），或临时将 `deployRef` 改为 `latest-commit`；不能把未满足前置的流程称为通过。
- 真实 DSH 分析会话的 SDD 只读证明与 `brief` 面板显示、分析详情展开、真实点击修复后的文档更新/新建与同提交、验证/发布会话、真实 PR 正文「SDD 文档变更」、真实 `sddMode=off/on` 与旧 001 记录面板行为均**未验证**；按 [specs/002-sdd-doc-sync/quickstart.md](../specs/002-sdd-doc-sync/quickstart.md) §3 执行并留证后再更新本节。
- `specs/002-sdd-doc-sync/checklists/sdd-doc-safety.md` 是评审方拥有的 checklist，实现阶段未修改、未代为勾选；其未决项与实现覆盖的对应关系以评审结论为准。

### 已知限制（002）

- 分析只读证明与修复收尾校验是「提示词 + 事后 git 快照」，不是 OS 级沙箱；分析会话改了又还原无法被发现。报告后的写入会在分析会话 `idle` 与首次修复前被复检拦截，但若分析会话在修复已经启动后仍继续写入，插件没有 OS 级隔离，仍依赖提示词与专用 worktree 的行为约束。
- 历史保留是机械下限（既有 Markdown 标题仍在、`tasks.md` 仅末尾追加）；文档语义正确性、验收标准质量仍由独立验证会话核对，不由插件判断。
- 插件不执行目标仓库 `.specify/scripts`，也不自动创建 `.specify/` 的宪法/模板/脚本；不解析 feature 语义。
- 旧 001 记录不迁移；缺 `brief` 的旧记录只能读取/展示，重新分析后才能按 002 修复。已有 PR/发布链接保持原样。

## 003-card-analysis-layout：卡牌分析区（简述 / 分析详情 / Spec 改动）（离线已验证；真实 UI 未验证）

实现内容（2026-12-25）：

- **新报告简述 `brief.summary`**：`spec_robot_issue_pipeline action=report` 的 `brief` 改为 `{ summary, featurePaths, candidates? }`，`required: ['summary','featurePaths']`。`validateBrief` 只接受新形状：`summary` 必须是非空字符串，trim 后 1–300 个 Unicode code point（`Array.from` 计数，emoji 算 1），空/仅空白/旧形状-only/>300 均拒绝并返回可读错误（超长含「简述最多 300 字」与当前字数），不静默截断、不写 `brief`/`spec`/`plan` 半成品。`brief` 落库为 `{ schemaVersion: 2, analysisId, summary, featurePaths, candidates, recordedAt }`，不写 `analysis`/`direction`；顶层 `pipeline.summary` 仍是较长分析摘要（进入分析详情），与 `brief.summary` 互不混用。分析 prompt 与工具/字段描述同步（bug 写根因/疑似根因或影响，优化写方向/目标，不复述验收标准/完整文件清单/长实现步骤；明确区分两个 summary；不写 JSON Schema `maxLength`，按 code point 在代码校验）。
- **校验分层与旧 002 兼容**：新增 `validateStoredBrief`，接受新 v2 summary 或旧 002 v1 `analysis`+`direction`（各 trim 非空、≤1000 UTF-16 码元，不依赖 `schemaVersion`/`analysisId`/`recordedAt`，不修改/不迁移/不写回）；`startFix` 仅把 `validateBrief` 换成 `validateStoredBrief`，其后代次、基准树路径复核、`sddFix` 授权/重试、清空旧结果、状态转移与会话创建不变。新 report 仍走严格 `validateBrief`，旧形状-only 被拒；旧 001 无 `brief` 仍不可修复。
- **客户端纯展示（无 React/IO）**：`briefSummary` 先取非空 `brief.summary`（trim），否则把旧 002 的 `analysis`/`direction` trim 后用「；」拼接并 `legacy:true`；没有结构化 `brief` 对象的旧 001 记录回退旧 `pipeline.summary`（trim 后按 code point 裁到含省略号总计 ≤300，超长取前 299 + `…`，`legacy:true`；无旧 summary 返回空、不伪造简述）。有 brief 对象但无可用文字或 stale `analysisId` 时返回空，不回退旧 summary。`briefFeatures` 只返回 `{features, candidates}`。`briefIsCurrent` 接受合法 v2 summary（≤300 code point）或旧 v1 `analysis`+`direction` 都非空（不新增长度上限）。新增 `specChangesForDisplay`：stage `none`/`planned`/`actual`/`both`；planned 来自当前 `briefIsCurrent` 的 `brief.featurePaths`，actual 来自当前 `analysisId`+`fixCommit` 的 `sddChanges`，candidates 仅展示；`hasChanges` 只看 planned/actual；`changeCount` 为 planned+actual 不同 path 数、不含 candidates；SDD 关闭/旧 001/全部 stale 返回全空；planned 与 actual 不合并。
- **卡片 UI（统一紧凑布局）**：所有卡片（含无 `brief` 的旧 001 记录）都只把「简述：」放在默认可见区（`BriefBlock` 走 `briefSummary`，无可用简述不渲染；不出现 feature 路径/候选/长详情）；分析详情按钮「展开分析详情 / 收起分析详情」为 `useState(false)` 默认折叠，带 `aria-expanded` 与 `useId` 生成的 `aria-controls`/区域 id（`hasAnalysisDetails` 由 brief、旧 summary、files、steps、spec、plan 或 Spec 改动决定，旧 001 有这些字段时同样显示入口；区域容器在折叠时仍存在，用 `hidden` 隐藏，内容仍只在展开时渲染）；展开后依次显示长分析摘要、相关文件、步骤、规格、计划，末尾是 `SpecChangesBlock`（仅 `hasChanges`）。`fixSummary`、`FixReportBlock`、`VerificationBlock` 移入独立且默认折叠的「展开修复与验证详情 / 收起修复与验证详情」区域（`fixOpen` + `fixRegionId`，仅在 fixSummary/fixReport/verification 存在时显示入口，折叠时容器仍存在并用 `hidden` 隐藏）；`hasFixDetails` 变 false 时复位 `fixOpen`。`pipeline.error` 与 `sddViolations` 红色 Alert 始终在全部折叠区外可见，分支/提交/文件数/PR 链接等短元数据保持可见。新增 `src/client/SpecChanges.tsx`：`SpecChangesBlock`（「Spec 文档改动」；计划节含动作 Tag+path 与「计划改动，点击修复后才会写入」；实际节含动作 Tag+path+文档文件，空则「（无文档文件）」；候选节「候选（未确定，非授权目标）」）与只读 `SpecChangesDrawer`（antd Drawer 右侧 460、`destroyOnHidden`、`closable={false}`、自绘 `aria-label="关闭"` 与底部「关闭」，Esc/遮罩沿用 Drawer 默认），与详情区共用同一份派生数据和同一 `SpecChangesBlock`。卡片按钮「Spec 改动（N）」与详情按钮同一行、仅 `hasChanges` 时显示，打开/关闭只改本地 `specOpen`（`hasChanges` 变为 false 时自动复位，避免数据恢复后未经点击自动弹出），不 fetch/POST、不改 pipeline 或详情状态。旧的 `!hasBrief` 分支与 140 字 `open` 摘要折叠已移除；旧的外层「SDD 文档变更」块已移除。未新增依赖（Drawer 已在 `SettingsDrawer` 的 bundle 闭包内）、路由、配置字段、状态或门禁；PR 正文与发布门不变，React external 与构建守卫不变。

### 003 验证状态

**离线已验证（2026-12-25，可重复）**：

- `pnpm test` → smoke 71/71、settings-model 8/8、pipeline-model 60/60、pipeline-view 26/26（共 165/165；001/002 既有语义回归保留，settings-model 未改、字段计数仍 4/7/12）。
- `pnpm typecheck`：无错误。
- `pnpm build`：通过构建守卫，重新生成 `dist/client.js`（600 KiB / 614,756 字节）；React 仍为 external，无新增依赖。
- 覆盖：300/301 ASCII 与 300/301 emoji（按 code point）、trim/仅空白/内部换行保留、旧形状-only 被拒且无半成品、v2 写入且无 `analysis`/`direction`、顶层 `summary` 不混、prompt/schema 断言；`validateStoredBrief` 新 v2/旧 v1 双形状、旧字段边界、summary 优先、不改入参；`briefSummary` 300/301 截断、emoji、旧 002 legacy 拼接/截断、旧 001 无 brief 回退旧 summary（trim/300/301/emoji、无 summary 不伪造、brief 存在不回退）、stale 空；`briefIsCurrent` 新旧形状与边界；`briefFeatures` 新形状；`specChangesForDisplay` 无数据/仅计划/仅实际/both/候选/仅候选/SDD 关闭/stale brief/stale sddChanges/旧 001 矩阵与 count 去重；旧 002 v1 brief 经 `startFix` 修复 → 验证 → 自动发布成功且 brief 逐字段不变；旧 001 无 brief 的 fix 仍被拒；UI 源码契约（旧 001 统一紧凑折叠、`!hasBrief`/140 字旧分支已移除、BriefBlock 只显示简述、`detailsOpen`/`specOpen`/`fixOpen` 默认 `useState(false)`、`aria-expanded`/`aria-controls`、折叠时持久 hidden 容器、状态复位、`fixSummary`/`fixReport`/`verification` 位于独立「修复与验证详情」折叠内、`sddViolations`/error 与短元数据在全部折叠外、SpecChangesBlock 位置/顺序、旧外层 SDD 块删除、按钮同行、Drawer 属性与自绘关闭、只读无 fetch/路由/状态写入、`package.json` 无 jsdom/testing-library/react-renderer 等新依赖）。

**真实环境未验证（T032–T035 保持未勾选）**：

- 真实 DSH 页面上的卡牌默认只显示简述、详情默认折叠、`aria-expanded` 可访问状态、展开/收起点击、无空标题；修复与验证详情独立默认折叠、`pipeline.error`/`sddViolations` 与 PR 元数据在折叠外可见；Drawer 从右侧打开、自绘关闭按钮/底部关闭、Esc 与遮罩关闭、无保存/修复按钮、打开/关闭不改变详情状态且无 POST；15 秒轮询后展开详情/Drawer 状态保持（筛选卸载后回默认）；旧 002 v1/旧 001 记录页面（含 #7 旧 001 的简述回退与统一折叠布局）、真实 report 拒绝与 300 字 summary 重报、真实 PR 正文 —— 均**未人工验证**，按 [003 quickstart](../specs/003-card-analysis-layout/quickstart.md) §3 执行并把证据记录到本节后再更新。
- 源码契约不等于真实 React 渲染；仓内不新增 React 渲染器/jsdom/testing-library。

## 入口

- **问题面板右上角「设置」图标按钮 → 右侧抽屉**（推荐入口）：抽屉里就是同一份配置表单，
  数据来自客户端 `configForms.get('dsh-spec-robot')`；关闭抽屉不影响面板轮询。
- 插件管理页 **Plugins → 本插件 → 行标题（带 ›）**：官方入口，同一份表单。

抽屉的关闭控件是**自绘**的：`closable={false}` + 标题栏里自己的 × 按钮 + 底部「关闭」。
原因：antd 内置的 × 在宿主页面里点了没反应（未定位到根因），自绘节点使用同一个 `onClose` 回调，
另外留了底部按钮作为第二条路径。
