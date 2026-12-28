# 数据模型
- Issue.routingDiagnostic 可缺失；有效尝试仅替换最新值。Diagnostic.at 为时间戳，Diagnostic.elapsedMs 为非负毫秒，Diagnostic.attempted、Diagnostic.manual 为布尔，Diagnostic.reason 为安全中文，Diagnostic.outcome 为 matched / pending / fallback / unchanged / direct。
- Diagnostic.candidates 仅包含授权候选，Candidate.projectId、Candidate.name 为项目标识与名称，Candidate.confidence 可选且仅展示有效 0–1 数值，Candidate.assignment 可选且限安全分工摘要，不记录原始返回或内部错误。
- Issue.status 和各 Task.status 均须为 open，且 Issue.pipeline、Task.pipeline 均不存在才有资格重试。成功复用 017 的单/多项目字段，清除失效归属字段；未获可靠匹配时仅更新诊断，过期时不覆盖并发修改。
