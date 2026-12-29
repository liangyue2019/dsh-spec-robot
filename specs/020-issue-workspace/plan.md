# Implementation Plan: 020-issue-workspace
## Summary
按[研究](research.md)将问题身份与轮次分离，按[数据模型](data-model.md)关联工作区和会话；见[宿主约定](contracts/workspace.md)、[验收](quickstart.md)。
## Technical Context
DSH Node Host、本地问题库、既有 workspaceRegistry 和会话服务。使用离线模拟宿主与临时目录验证，再核对用户授权的 #12。工作区按问题复用，不增加定时扫描。
## Constitution Check
设计前后通过：只用公开宿主契约，不加内部依赖、未鉴权接口或全局配置；修复执行隔离优先于归集。测试先行，保留既有三门和实测边界。
## Project Structure
joint.js 区分问题工作区与执行轮次；jointRuntime.js 组织目录、阶段会话和安全归集；test/joint-runtime.mjs 与 test/smoke.mjs 做回归。历史归集与正常任务分开，先清点后验证，结果写入 docs/STATUS.md。