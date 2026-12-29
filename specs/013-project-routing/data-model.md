# 数据
board.botRoutes: Record<botId, BotRoute>；BotRoute.projectIds 为不重复的活动项目 ID 数组，可空，defaultProjectId 为其中一项或 null，groups 为 {groupId:string,projectIds:string[]}[]，群 ID 唯一、群范围为非空子集。缺规则的机器人按 botProjects[botId] 或 default 单项、无显式默认处理。Issue.projectId=null 表待分配，缺字段仍为 default。Issue.routingReason 可为 unbound/ambiguous/unknown-key/conflict/out-of-scope。
