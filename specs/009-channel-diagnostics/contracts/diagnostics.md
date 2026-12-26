# 契约
`GET /dsh-spec-robot/bots` 的 `bots[].diagnostic`、`spec_robot_channel_status` 的 `channels[]` 和兼容字段 `board.channelDiagnostics[]` 均来自同一实例的内存统计。卡片按 `botId` 和 `platform` 核对，不依赖数组顺序。问题面板不再展示诊断。

- 身份与状态：`botId`、`botName`、`platform`、`status`、`startedAt`。
- 收件与解析：`received`、`lastReceivedAt`、`lastType`、`parsed`、`parseFailed`。
- 过滤与处理：`filtered`、`lastFilter`、`lastFilterAt`、`processed`、`lastVerdict`。
- 回复与异常：`replied`、`replyFailed`、`lastReplyAt`、`lastError`、`lastErrorAt`、`lastCode`。

时间和计数为 number，其余为 string；`lastFilter`、`lastVerdict`、`lastError` 使用受控中文标签。适配器 `report(stage, detail)` 上报回调、解析和过滤；有可用数字码时通过 `platformCode` 传入。
