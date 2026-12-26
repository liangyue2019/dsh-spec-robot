# 接口
设置字段见 data-model.md，身份配置 > WECOM_BOT_ID / WECOM_SECRET 环境 > 同名 dotenv。现有鉴权列表增加 wecomStatus 状态字符串，不返回密钥、原始帧。适配器实现 006 start/stop/allows/reply/download；SDK message 回调映射 text、image、mixed；以原请求标识被动回复。图片保存在现有受控媒体目录。
