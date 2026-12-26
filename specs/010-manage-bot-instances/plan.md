# Implementation Plan: 多机器人管理
010-manage-bot-instances · 2026-12-26 · [规格](spec.md)
## Summary
单一管理列表取代固定账号表单，旧配置只作为初始值，按 ID 增量协调实例；账号隔离、原路回复、逐台诊断。
## Technical Context
Node ESM、现有 SDK、React TSX 与 Ant Design、宿主凭据记录。目标至少六台，操作不触发全量重载，离线测试模拟连接。
## Constitution Check
设计前后通过 I–V：沿用 inject 与鉴权，不增加依赖，授权设置仅供本人；旧凭据逐字段解析，新增使用凭据服务；保留构建守卫与 external；三门、产物、验证记录随提交。
## Project Structure
文档见 research.md、data-model.md、contracts/http.md、quickstart.md、tasks.md。bots.js 管理存储与 HTTP，index.js 适配器创建及路由，diagnostics.js 统计，src/client 管理与面板，test 离线验证。
## Complexity Tracking
无例外。首次管理写入冻结迁移快照，避免旧配置回灌；不清除用户原配置。

## 来源筛选补正
Select 固定三平台选项，清除即查看全部；筛选只比较平台，不依赖机器人列表。卡号使用高对比粗体。

## 机器人卡片
在原鉴权机器人列表响应中按实例 ID 附加同源诊断，复用 5 秒轮询，保留旧面板接口兼容性。BotManager 中渲染摘要与独立折叠详情，问题列表不再渲染监控信息。
