# Bot
Bot.id 由服务端生成且稳定，Bot.name 非空唯一，Bot.platform 为 qq/wecom/feishu，Bot.accountId 与平台组合唯一，Bot.secret 只写、同账号留空保留，Bot.enabled 和 Bot.respondToC2C 为布尔，Bot.allowedGroups 字符串数组。旧未配项可待配置。停用→连接中→就绪或异常；重连接管旧回调。Issue.botId、Issue.botName 可选历史快照。
