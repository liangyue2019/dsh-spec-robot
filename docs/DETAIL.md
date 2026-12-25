# DSH Spec Robot

把 QQ 官方机器人接入 DeepSeek Harness（DSH）的插件：接收 QQ 群聊消息、映射到 DSH Agent 会话并回复；默认开启问题模式，将问题登记到「问题」面板，并可从面板触发自动分析、修复、独立验证和发布。

## 功能

- 通过 QQ 官方机器人出站 WebSocket 接入，不需要公网 IP 或入站端口。
- 一个 QQ 群/单聊对应一个 DSH Agent 会话，同一 QQ 会话串行处理。
- 默认问题模式：群消息经分类器判断是否登记为缺陷/优化建议；结果写入问题库并显示在侧栏「问题」面板，支持图片证据与引用文本。
- 可选自动修复流水线：分析（规格与计划）→ 手动修复 → 独立验证 → 发布 draft PR 或 compare 链接；不会推送 main，也不会自动合并。
- 机器人在长任务中可用 `spec_robot_qq_send` 主动发送进展；可用 `spec_robot_qq_status`、`spec_robot_issues` 等工具查询状态和问题。

## 使用

1. 安装插件后，在 DSH 的 **插件 → DSH Spec Robot → 配置** 中填写 QQ 开放平台的 AppID 与 AppSecret（也可使用环境变量或 `.env`）。
2. 在 QQ 群里 @ 机器人发送消息；被判定为问题的消息会登记到侧栏「问题」面板。
3. 在问题面板查看状态、分类、截图和流水线进度；需要自动修复时先配置目标仓库与测试命令。

完整功能和使用流程见仓库根目录的 `README.md`；全部配置字段见 `docs/CONFIGURATION.md`；自动修复流程见 `docs/AUTO-FIX.md`。

## 已知限制

- 断线期间的消息不保证补回；会话映射仅在内存中。
- 单聊（C2C）默认关闭；语音、表情等非文本入站类型未处理；主动消息没有配额控制。
- 凭据尚未迁移到 `ctx.credentials`；配置在 profile 中的 AppSecret 会以明文保存。
- 自动修复的验证只读约束基于提示词和工作区快照，不是 OS 级沙箱；完整限制见 `docs/STATUS.md`。
