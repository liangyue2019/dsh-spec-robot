# Implementation Plan: 项目仓库与自动修复
012-project-autofix · 2026-12-27 · [规格](spec.md)
## Summary
分离项目策略和本机控制；按问题生成快照，隔离异步任务、Git 缓存、验证和发布。
## Technical Context
Node ESM AsyncLocalStorage，现有 React/TSX、Ant、JSON board、pnpm；见 research.md、contracts.md、data-model.md、quickstart.md。
## Constitution Check
前后通过：复用鉴权和宿主生命周期；密钥不进入项目；保留外置 React、只读分析、专用 Worktree 及人工发布门。必须验证历史、双项目及三门。
## Project Structure
projects.js 负责投影和变更，index.js 负责 Host 上下文与路由，src/client 共享编辑入口。test/smoke.mjs 和客户端模型离线验证。