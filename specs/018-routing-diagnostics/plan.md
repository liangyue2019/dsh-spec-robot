# Implementation Plan: 018-routing-diagnostics
## Summary
按 [研究](research.md) 合并归纳信息和职责推断，保留 017 校验；以 [数据模型](data-model.md) 安全记录诊断，面板与助手复用 [重试契约](contracts/rematch.md)。
## Technical Context
DSH Node Host、React TS 面板、本地 JSON，复用现有模型和匹配时间限制。每次有效重试最多调用一次项目匹配，提交前重读当前库、问题和授权候选。以模拟模型、临时问题库、客户端模型测试及 [验收步骤](quickstart.md) 验证。
## Constitution Check
设计前后通过：只用宿主公开接口、鉴权路由和既有依赖；输入脱敏、输出白名单；不授予模型执行权限，不绕过项目隔离。需离线三门、构建产物、只读 UX 评审并单列实测状态。
## Project Structure
index.js、channels.js 处理归纳匹配、诊断和路由范围，index.js 复用服务注册 POST 与工具。src/client/IssuePanel.tsx、types.ts 和视图模型实现入口、结果和能力检测；test/smoke.mjs 和视图测试回归，文档与构建产物同步。
