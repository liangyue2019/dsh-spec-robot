# Implementation Plan: 侧栏面板
016-sidebar-panels · 2026-12-28 · [规格](spec.md)
## Summary
客户端本地保存视图；动态配对注册 main/sidebar.panellist。用插件图标作为样式锚点，右侧菜单隔离事件；页内同一菜单。先限定项目再筛选。
## Technical Context
React TSX，Ant，localStorage，pnpm；见 research.md、data-model.md、contracts.md、quickstart.md。
## Constitution Check
已核对运行时槽位，保持同 ID 配对、可释放注册、宿主 external 和构建守卫；不改 Host 和问题库。实机不足明确记录。
## Project Structure
src/client/index.tsx 生命周期与菜单；panelModel.ts 模型和持久化；PanelDialog.tsx 表单；IssuePanel.tsx 展示。test 离线回归。