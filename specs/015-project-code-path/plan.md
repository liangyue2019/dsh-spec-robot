# Implementation Plan: 代码保存路径
015-project-code-path · 2026-12-28 · [规格](spec.md)
## Summary
项目配置增加可选保存根，沿用当前每轮快照与项目隔离键。
## Technical Context
Node ESM、React TSX、Git 和本地问题库，pnpm 三门；见 research.md、data-model.md、contracts.md、quickstart.md。
## Constitution Check
前后通过：复用鉴权、不引入依赖或扩大 Agent 权限，使用专用子目录，拒绝链接跳转及非托管工作区。
## Project Structure
projects.js 配置与目录检查；index.js 路径和执行；src/client 编辑及展示；test/smoke.mjs 临时仓库落盘验收。

## US1 浏览扩展
两个客户端入口注入同一 React Context，点击时从可选 uiWorkspace 服务调用 pickDirectory()；返回 null 不改值，失败提示手输。编辑器复用原草稿更新并使旧来源的检测和说明生成失效。不增 Host 路由和依赖。
