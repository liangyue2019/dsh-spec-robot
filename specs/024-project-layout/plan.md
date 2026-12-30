# Implementation Plan: 项目独占根目录

**Branch**: `024-project-layout` | **Date**: 2026-12-30 | **Spec**: [spec.md](spec.md)

## Summary
统一计算仓库、问题副本、常驻源码和环境路径。新布局在独占根内直接管理，旧布局按原身份复用；迁移仅切换未来新任务。只读方案会话绑定已保存项目的常驻源码。

## Technical Context
Node 22 ESM 与 Git Worktree；React、TypeScript、Ant Design，DSH 公开服务。项目策略、历史快照和本地标识，无新增依赖。按项目按需初始化，保存不克隆。临时离线 Git 仓测试，另核实宿主界面。

## Constitution Check
设计前后均通过：保留鉴权、会话只读策略及修复专用目录，不增加内部依赖；不记录凭据、不跟随目录链接、不擅自移动资源。修改客户端后通过类型、离线回归和构建守卫，提交产物并披露未实测项。

## Project Structure
- [选型](research.md)、[数据模型](data-model.md)、[接口](contracts/layout.md)、[验收](quickstart.md)。
- `projectLayout.js` 集中路径和归属检查；`projects.js` 管理策略与迁移；`index.js` 在环境会话投递前通过宿主 `permissionPresets` 设置并回读 `auto`；`package.json` 包含运行模块。
- `src/client` 展示独占目录与旧版迁移确认，环境咨询使用项目身份；`test/` 覆盖两版、冲突、历史保留和会话；同步说明及 `dist/client.js`。
