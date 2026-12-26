# Implementation Plan: 多渠道消息路由
006-channel-routing | 2026-12-26 | [规格](spec.md)
## Summary
先解耦公共服务与 QQ 启动，再用账号绑定的适配器实现按会话串行、原路回复与去重，最后组合筛选。
## Technical Context
DSH Node 22 ESM、TSX/Vite、原 JSON 库、pnpm 离线测试；无新增依赖。一个真实渠道、两个模拟来源，2048 条去重窗口。兼容 QQ 旧工具参数和凭据优先级。
## Constitution Check
设计前后通过：沿用注入和鉴权，不改修复权限、凭据存储、external；新增 Host 文件随包交付，重建 dist，三门和文档必做，实机另列。
## Project Structure
[研究](research.md) → [数据](data-model.md)、[契约](contracts/channel.md)、[验证](quickstart.md)。channels.js 纯路由；index.js 集成 QQ、公共会话与存储；src/client 配置及来源；test 离线覆盖。
## Complexity Tracking
无例外。
