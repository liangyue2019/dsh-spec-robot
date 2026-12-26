# 数据
Config.feishuEnabled、Config.feishuRespondToC2C 默认 false；Config.feishuAppId、Config.feishuAppSecret 连接必需；Config.feishuAllowedGroups 空不限。Message.platform=feishu，Message.eventId=message_id，Message.target=chat_id，发送者 open_id。Message.attachments 最多五张，单张 10 MiB，临时键不落库。状态 disabled/unconfigured → connecting → ready 或异常，停用 stopped。
