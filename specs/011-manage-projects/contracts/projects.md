# Host 鉴权接口
问题库 GET 增加 projects、botProjects、issues[].projectId。POST /dsh-spec-robot/projects JSON：{action:'create',name}、{action:'rename',id,name}、{action:'archive'|'restore',id}、{action:'bind',botId,projectId}。成功 {projects,botProjects}，失败 {error}。机器人列表沿用 GET /dsh-spec-robot/bots。
