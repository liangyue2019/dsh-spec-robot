# 决策
采用飞书官方 Node SDK 1.78.0 管理长连接、应用授权与事件分发，不自写帧协议，不开放公网回调。依据 https://open.feishu.cn/document/server-docs/event-subscription-guide/event-subscription-configure-/request-url-configuration-case ，三秒内确认，异步交给 006 队列。读取机器人自身 open_id 校验群提及，不按昵称猜测。沿用现有配置优先级，推荐环境注入，不新增密钥库。
