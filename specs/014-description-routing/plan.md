# Implementation Plan: 项目说明
014-description-routing · 2026-12-28 · [规格](spec.md)
## Summary
按基线只读取 README，无工具模型返回说明草稿；入队固定候选并在确认是反馈后按说明选项。
## Technical Context
Node ESM、Git、React TSX、Ant、宿主 llm.stream，参见 research.md、data-model.md、contracts.md、quickstart.md。
## Constitution Check
前后通过：不引入依赖，宿主鉴权，参数化 Git、无检出、受限输入、脱敏、独立结构化响应，保留构建守卫；智能归属只登记不启动流水线。
## Project Structure
readme.js 文档读取；channels.js 和 index.js 决策与路由；src/client 草稿和标签；test 离线验证。