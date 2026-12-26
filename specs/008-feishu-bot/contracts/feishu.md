# 契约
配置 > FEISHU_APP_ID / FEISHU_APP_SECRET 环境 > 同名 dotenv。现有鉴权列表增加 feishuStatus，不能包含原始错误。006 适配器 start/stop/allows/reply/download；im.message.receive_v1 接收 text/image/post，群须 mentions 匹配本机，私聊须开启；仅以 message_id 回复。用 SDK 消息资源读取图片，不处理外部 URL。
