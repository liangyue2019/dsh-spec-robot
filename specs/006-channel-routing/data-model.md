# 006 数据
渠道由非空 platform、accountId 标识；停用/缺配置不启动，启动失败单独记录，卸载停止。消息有 kind(group/c2c)、target、conversation、eventId、text、attachments。路由键为平台、账号、类型、目标元组；有号时附加 eventId 去重。问题新增 platform、accountId，保留 conversation；无 platform 视作历史 QQ，不猜账号。
