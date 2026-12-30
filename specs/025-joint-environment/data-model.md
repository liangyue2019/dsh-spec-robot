# 数据模型
项目策略可选 jointTestCommand，分析快照冻结；pipeline.environment 存白名单能力和说明指纹，不保存正文。问题 priorClarifications 按项目保留既有答复。新 joint.requiresIntegration=true；joint.integration 记录 status、runId、摘要和成员 projectId/analysisId/commit/evidence。preparing → planned → fixing → verifying → 完整证据后 publishing，否则 partial/failed。历史独立记录和已批准的旧发布不伪造新证据。
