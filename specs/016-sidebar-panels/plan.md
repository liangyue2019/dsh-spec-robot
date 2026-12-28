# Implementation Plan: 侧栏面板
016-sidebar-panels · 2026-12-28 · [规格](spec.md)
## Summary
客户端本地保存视图；动态配对注册 main/sidebar.panellist。用插件图标作为样式锚点，右侧菜单隔离事件；页内同一菜单。先限定项目再筛选。
## Technical Context
React TSX，Ant，localStorage，pnpm；见 research.md、data-model.md、contracts.md、quickstart.md。
## Constitution Check
已核对运行时槽位，保持同 ID 配对、可释放注册、宿主 external 和构建守卫；不改 Host 和问题库。实机不足明确记录。
## Project Structure
项目管理保留完整数据用于校验和全局设置，仅在显示层应用 panelProjects。修改范围复用本地面板存储，保持当前抽屉打开；新建后按唯一名称匹配返回 ID，若本地写失败提示关联已有项目。全部项目模式自动包含未来项目，不在此模式提供移出。
模型保存纯文本图标键和中文搜索词，组件使用静态具名导入，避免全量引入。展开侧栏通过已有 data-sidebar-scrollport 标记隐藏首字并保留对齐。搜索、取消和清空只更新草稿；不改 Host。
src/client/index.tsx 生命周期与菜单；panelModel.ts 模型和持久化；PanelDialog.tsx 表单；IssuePanel.tsx 展示。test 离线回归。
