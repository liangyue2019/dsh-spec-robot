# 项目接口
沿用 POST /dsh-spec-robot/projects：action=create 或 edit，edit 带 id；name,key,description,autoFix 与数据模型一致；旧 action 全部兼容。返回及问题库中 projects[] 增加 key,description,autoFix,ready(含全局开关),inherited(默认项目继承旧配置)，botProjects 不变。仓库检测沿用现有接口，传 repoUrl,localPath,baseBranch,deployRef,tagPattern。GET /dsh-spec-robot/projects 返回同样项目数据和 enabled 全局开关，供设置页使用。
