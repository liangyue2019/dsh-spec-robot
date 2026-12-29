# 数据
board.projects: {id,name,archived}[]，保留 default，新增用 UUID，名称去空白后 1–64 字符且大小写不重复。botProjects: Record<botId,projectId>，绑定 default 等于解除。issue.projectId 缺省按 default 读取；改绑不回写历史。
