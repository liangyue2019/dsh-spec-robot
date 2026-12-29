# 问题与联合轮次
- 问题库身份与 Issue.id 确定工作区归属；Joint.workspaceId 指向经核实的宿主登记。工作区标题是展示文本，不作身份或路径。
- Joint.runId 继续隔离执行及授权；Joint.sessions 区分分析、修复、验证。新轮次保留历史对话，不能借旧轮身份派发工作。
- Task.pipeline.worktree 只来自本次已校验的专用副本。跨轮当前目录列表与历史会话分开管理。
