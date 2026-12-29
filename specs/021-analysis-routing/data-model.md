# 纠偏与阶段关系
- Issue.projectId 保留原归属；Issue.tasks 仅可靠扩展时产生，包含原项目与协作项目，各项绑定唯一授权项目和分工；Issue.correction 保存 reason、sessionId、analysisId 以追溯原分析。
- Pipeline.correction 的 status 为 pending 或 blocked 时须拦截单项修复，reason 说明原因，允许重新分析。不得将旧轮授权带到新方案。
- Pipeline.worktree 是单仓工作区唯一允许的根；不能通过会话归属向其他目录增加写入权限。
