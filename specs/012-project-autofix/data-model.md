# 数据
Project.key 可选唯一大写标识（字母开头，数字、短横线、下划线，最多24）；Project.description 最多500。Project.autoFix 包括 enabled, repoUrl(远程), localPath(绝对路径优先作为克隆来源), baseBranch, deployRef, tagPattern, autoAnalyze, sddMode, testCommand, testTimeoutSec(1–3600 默认600), prMode。枚举同旧设置。全局 enabled、maxConcurrent 不随项目保存。pipeline.projectConfig 保存本轮项目执行快照。
