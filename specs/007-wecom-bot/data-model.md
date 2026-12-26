# 数据
Config.wecomEnabled 默认 false，Config.wecomBotId 和 Config.wecomSecret 启用连接必需，Config.wecomAllowedGroups 空表示不限，Config.wecomRespondToC2C 默认 false。状态从 disabled/unconfigured 到 connecting、ready 或异常。Message.platform 固定 wecom；Message.eventId 取 msgid，Message.target 为群 chatid 或单聊 userid。Message.attachments 最多五张，单张上限 10 MiB，临时数据不落库；纯图片作为待补充反馈登记。
