# 联合轮次
- Issue.joint 可缺失，单项目与旧记录保持原处理方式；联合执行以整个问题的项目集合为准，不以当前面板筛选为准。
- Joint.runId 唯一绑定本轮；Joint.status、Joint.phase 表示整体状态及当前阶段。分析→待确认→协同修复→独立及联合验证→按策略发布；异常写 Joint.error，禁止将失败误算为通过。
- Joint.sessions 按 analysis、fix、verify 区分协调会话。Joint.summary、Joint.contract、Joint.questions 保存方案、跨项目约定、待决事项。Joint.batches 为按执行顺序排列的项目 ID 数组的数组，非空批次、每项目恰好一次。
- Task.pipeline 继续保存各自仓库、工作目录、分析代次、执行会话、提交、验收及发布结果。联合发布要核对每个当前任务与当前提交的完整验收证据。
