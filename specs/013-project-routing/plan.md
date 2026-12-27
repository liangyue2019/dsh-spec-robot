# Implementation Plan: 多项目路由
013-project-routing · 2026-12-28 · [规格](spec.md)
## Summary
单库维护双向绑定，入队前按群和正文解析，null 单独分配。
## Technical Context
Node ESM、React TSX、Ant、JSON，pnpm 三门。依据 research.md、data-model.md、contracts.md、quickstart.md。
## Constitution Check
前后通过：不加依赖、沿用鉴权及受控工作区，保留白名单和去重，未分配不执行，不解释引用、密钥或指令，保留构建守卫。
## Project Structure
projects.js 管理配置；channels.js、index.js 连接路由；src/client 共享编辑器和问题筛选；test 自动验收。