# 重新识别
- GET 问题列表返回 board.rematchSupported=true 和可选 issue.routingDiagnostic，详见 [数据模型](../data-model.md)。旧 Host 不提供能力标识时不发请求。
- 宿主鉴权 POST /dsh-spec-robot/rematch，输入 {id}（正整数），正常返回 {ok:true,matched:boolean,issue,message}。matched=false 表示保留原归属。非法、无权限、已处理或冲突请求拒绝，不得覆盖旧记录。
- spec_robot_issues 新增 action=rematch，参数 id，复用相同检查、匹配和写回，以工具摘要反馈结果。不得从调用参数接收候选、目标项目或模型结论。
