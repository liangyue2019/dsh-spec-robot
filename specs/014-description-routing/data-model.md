# 模型
Project.description 仍为最多 500 UTF-16 单元。Issue.routingSource 可为 description，表示由说明匹配，不能入自动分析队列。入队候选仅在内存中保存 id 和说明，不持久化。模型输出 {choice:1-based 序号或0,confidence:0..1}；仅接受合法范围内序号、非空说明、置信度至少 0.85。
