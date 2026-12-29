# 研究结论
- 决策：复用单项目 openQuestions/assumptions 和联合 summary/contract/questions，新增可选统一 review 结构而不改写旧分析字段。
- 理由：旧历史记录缺结构化审阅字段；可增量展示并保留现有确认生命周期。
- 决策：每项推荐值为 0-based 索引；decisions 按顺序对应原问题。用户答案按题号序列化到现有 answer/clarification，受已有输入长度限制。
- 理由：选项可以逐题核对且推荐不自动等于授权；兼容现有修复主 Agent 的输入。
- 决策：单项目存 Task.pipeline.review，联合方案存 Joint.review；技术与环境信息折叠，不引入重复或更高敏配置副本。
- 决策：#13 重置仅为一次性本机操作，精确校验状态和轮次，先备份再修改；不建立通用重置路由。
