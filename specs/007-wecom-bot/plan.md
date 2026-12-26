# Implementation Plan: 企微接入
007-wecom-bot | 2026-12-26 | [规格](spec.md)
## Summary
复用 006，独立启停企微，原请求回复，安全保存截图。
## Technical Context
Node 22 ESM Host、TSX/Vite、原 JSON 库。用官方 SDK 1.0.7 处理长连接和媒体解密；锁定依赖，测试加载和离线替身。单账号、最多五张，每张不超过 10 MiB。
## Constitution Check
设计前后通过：不引入宿主内部包或新路由；只展示受控状态，表单沿用 volatile 与配置优先级，推荐外部环境托管。重建客户端、离线三门、记录实机边界。
## Project Structure
[研究](research.md)、[数据](data-model.md)、[接口](contracts/wecom.md)、[验证](quickstart.md)。wecom.js 适配；wecomMedia.js 图片；index.js 配置、状态、媒体与注入；src/client 配置及状态；test 离线验证。
## Complexity Tracking
无例外。
