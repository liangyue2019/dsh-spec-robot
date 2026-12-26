# GET / POST /dsh-spec-robot/bots
每项额外返回 diagnostic（对应本机 channelDiagnostics 行），只用于展示，不写入配置。旧版缺失时提示重载。
鉴权 handler，no-store。GET 和成功 POST 返回 {bots:[{id,name,platform,accountId,enabled,respondToC2C,allowedGroups,configured,status}],managed:boolean}。JSON POST {action:'save',bot:{id? (新增省略),name,platform,accountId,secret?,enabled,respondToC2C,allowedGroups}} 或 {action:'delete'|'toggle'|'reconnect',id,enabled?}。失败非 2xx {error:安全中文}。面板 channelDiagnostics 增加 botId、botName；问题同名字段。
