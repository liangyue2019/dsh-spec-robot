# 006 接口
适配器提供 platform、accountId、start(receive)、stop()、allows(message)、reply(message,text)、可选 download(url)。路由将受信来源和 routeKey 覆盖到消息，绑定原适配器处理，不从用户文本取路由。qqEnabled 默认 true；QQ 状态区分 disabled/unconfigured，发送不可用时拒绝。现有鉴权列表增加可选 platform、accountId；面板按实际来源组合过滤。
