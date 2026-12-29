# 接口
POST /dsh-spec-robot/projects/description 需宿主鉴权，JSON {repoUrl,localPath,baseBranch}，本地优先，使用基线分支而非部署标签。成功 200 {description}，失败 {error}。不落库，保存项目才生效。项目路由面板提示说明匹配；问题卡片标识智能归属。
