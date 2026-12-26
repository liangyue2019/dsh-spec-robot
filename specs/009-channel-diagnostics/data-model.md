# 数据
010 起每个实例建立独立摘要。Row.botId 是稳定的内部实例 ID，Row.botName 为当前名称，Row.platform 为 qq/wecom/feishu，不能单独作为唯一键。时间为毫秒，零为暂无。计数为非负数；Row.lastCode 仅取平台或 HTTP 数字码字符串，缺失为空。原因仅固定标签。改名保留统计，重建该实例或重载插件后重新计数。
