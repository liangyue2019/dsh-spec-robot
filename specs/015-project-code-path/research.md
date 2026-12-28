# 决策
现有 autofixRoot 统一定位 repos 和 worktrees，复用隔离键与快照。自定义目录增加专用子目录，避免碰触其他内容；不复用只读来源 localPath，不启用历史预留字段。
