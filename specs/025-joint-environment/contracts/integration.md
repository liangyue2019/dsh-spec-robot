# 管理员联调契约
在一个参与项目设置 jointTestCommand，由 Host 在对应专用工作树执行一次。DSH_JOINT_MANIFEST、DSH_JOINT_RESULT 分别传入独立清单和待写入结果的绝对路径。清单含 nonce、runId、projects（projectId、analysisId、commit、worktree、environment）。仅用指定工作树，隔离端口、数据和账号，清理自启服务。成功须退出 0 并产生受限 JSON 回执：同 nonce、runId、passed=true、非空 evidence 和全部 projects（逐一匹配 projectId、analysisId、commit、passed=true、非空 evidence）。无凭据、无完整日志。缺失或错误不得发布。
