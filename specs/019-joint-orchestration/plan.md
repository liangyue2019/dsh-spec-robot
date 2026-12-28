# Implementation Plan: 019-joint-orchestration
## Summary
采用[研究结论](research.md)，按[联合轮次](data-model.md)聚合既有独立项目流水线。以[受控入口](contracts/joint.md)统一调度，按[验收指南](quickstart.md)区分离线测试与桌面实测。
## Technical Context
DSH Node Host，React/TS 面板，本地问题库。复用公开 workspaceRegistry、sessionController，按宿主能力登记问题工作区多目录；协调者通过插件工具组织独立工作会话。串行批次内允许并行，异步写回校验作用域、轮次和身份；保留每个任务的仓库快照及提交级验证。
## Constitution Check
设计前后检查通过：公开契约、鉴权、脱敏、无新增内部依赖；只读分析和验证，修复仅限专用副本，插件负责 Git。保留客户端构建守卫、离线三门、独立 UX 评审及真实限制记录。
## Project Structure
index.js 集成协调、工作区、会话、鉴权与发布门禁；src/client/IssuePanel.tsx、types.ts 和视图模型提供整单入口；test/ 离线覆盖双仓与历史兼容。同步文档和 dist/client.js。
