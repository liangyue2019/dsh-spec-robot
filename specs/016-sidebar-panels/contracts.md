# 契约
panelModel.ts 导出 Panel、DEFAULT_ID、DEFAULT_PANEL、PanelAction='create'|'edit'|'delete'，panelIssues(panel,issues) 和 panelProjects(panel,projects)。PanelDialog.tsx 默认导出，props {panel:Panel,action:PanelAction,panels:Panel[],onClose:()=>void,onSubmit:(next:Panel|null)=>void}。IssuePanel.tsx 增 panel:Panel、panelMenu:React.ReactNode。加载项目只用现有 GET /dsh-spec-robot/projects。侧栏及页内操作复用同一编辑器。
