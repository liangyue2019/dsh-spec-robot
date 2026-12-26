# Implementation Plan: 飞书机器人
008-feishu-bot | 2026-12-26 | [规格](spec.md)
## Summary
独立渠道复用 006；飞书官方 SDK 快速确认，按机器人 open_id 核对提及，按消息回复。
## Technical Context
Node 22 ESM Host、TSX/Vite、原 JSON 库。锁定 @larksuiteoapi/node-sdk 1.78.0，验证离线加载、账号与资源限制；单应用，五张图，单张 10 MiB。
## Constitution Check
设计前后通过：沿用注入、鉴权、volatile 和逐字段优先级，推荐环境注入，禁原始 SDK 日志；不新增客户端依赖，重建产物并跑三门。
## Project Structure
[研究](research.md)、[数据](data-model.md)、[接口](contracts/feishu.md)、[验证](quickstart.md)。feishu.js 连接与回复；feishuMessage.js 消息和资源；index.js Host 集成；src/client 配置状态；test 离线覆盖。
## Complexity Tracking
无例外。
