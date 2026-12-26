# Implementation Plan: 渠道诊断
009-channel-diagnostics · 2026-12-26 · [规格](spec.md)
## Summary
适配器在解析前发受控阶段信号，路由与处理层补充统计。010 起每台机器人独立计数，工具和设置卡片读取同源快照，问题面板不再渲染诊断。
## Technical Context
Node 22 ESM、TSX/Vite；每端常量空间，离线夹具，不增加依赖。
## Constitution Check
设计前后通过：沿用现有鉴权列表与工具开关，不记录原文或新增权限。三门及重建必需。
## Project Structure
[研究](research.md)、[数据](data-model.md)、[契约](contracts/diagnostics.md)、[验证](quickstart.md)。diagnostics.js 聚合；index.js、channels.js、飞书企微适配器埋点；src/client 展示。
## Complexity Tracking
无例外。
