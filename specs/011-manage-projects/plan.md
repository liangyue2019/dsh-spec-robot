# Implementation Plan: 多项目
011-manage-projects · 2026-12-27 · [规格](spec.md)
## Summary
问题库内扩展项目、绑定与入站归属，面板管理筛选，Host 拒绝非默认项目流水线。
## Technical Context
Node ESM、React TSX、本地 JSON，沿用 pnpm 测试与构建。
## Constitution Check
设计前后均通过：沿用 inject 和 auth required；不增加依赖、不接触密钥、不扩大流水线权限；自动测试、构建、实机未验证项分别记录。
## Project Structure
projects.js 领域操作，index.js 路由、收集、保护，src/client 面板，test 回归。见 research.md、data-model.md、contracts/projects.md、quickstart.md。
