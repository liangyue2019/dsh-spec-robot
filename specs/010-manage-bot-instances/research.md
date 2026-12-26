# 决策
1. 复用 channels.js:25 的账号路由，每实例独立 router，避免全量重启。三端适配器按身份创建，QQ 主动发送无明确绑定且有多账号时拒绝。
2. 宿主 credentials.modifyRecord 支持串行替换 grant；用单个版本化记录维持列表原子性，不把密码放进数组表单。首次变更前投影旧配置，之后以记录为准，空数组有效。服务不可写则提示，禁止明文降级。
3. webServer.register 的 resource 只支持读取，使用鉴权 handler 支持 JSON POST；涉及消息授权和密钥的修改仅供用户操作。复用现有面板与工具读取诊断。
