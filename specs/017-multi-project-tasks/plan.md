# Implementation Plan: 017-multi-project-tasks
## Summary
按 [研究](research.md) 多选并校验，按 [模型](data-model.md) 存储，按 [接口](contracts/actions.md) 操作；见 [验收](quickstart.md)。
## Technical Context
DSH Node Host、React TS 客户端、本地 JSON。一次反馈最多一次项目匹配，使用已有分类模型；临时 Git 和模拟模型离线测试。
## Constitution Check
设计前后均通过：不加依赖，不改变宿主契约和鉴权，模型仅收候选公开信息；只读分析、项目独立 worktree、旧版与发布门禁保留。三门检查及只读 UX 评审。
## Project Structure
channels.js、index.js 负责路由，按项目上下文解析任务和写回，后台轮询逐任务执行；src/client 模型先按范围投影再计数及渲染；test 回归。