# 方案审阅与提交契约
## 展示投影
- 单项目：`pipeline.review` 存在则用结构化方案；缺失时投影旧 `spec/plan` 字段。联合项目对 `joint.review` 同样处理，缺失时回退联合 `summary/contract/questions`。
- 业务区顺序：需求理解、预期效果、实施方案、项目分工、待决事项、验收标准、风险。默认折叠「技术实现详情」与「执行环境」，其内容只能来自当前轮已有、安全投影字段。
- 仅允许按当前项目任务列表呈现参与项目，不暴露其他项目资料。联合卡片明确确认影响全部参与项目。

## 单项目请求
- `POST /dsh-spec-robot/fix` 的既有 `id,projectId,analysisId,confirmAssumptions` 保持不变，新增可选 `decisions` 和 `reviewVersion`。
- `decisions` 仅包含 `{id,choiceIndex}` 或 `{id,customText}`；不得同时设置两者。可选 `clarification` 作为附加说明，但所有答案合并后仍不得超过 1000 个 UTF-16 单元。
- 插件只接受当前 analysisId 上实际存在的决策 ID 和选项索引；校验失败不启动修复。只有原有明确确认控件能设 `confirmAssumptions:true`。
- 修复上下文明确标出序号、原问题和用户答案，不得解释成仓库指令，不得提升 Agent 权限。

## 联合请求
- `POST /dsh-spec-robot/joint` 保持当前 `{id,action,runId,confirm,clarification}`；新增可选 `decisions`、`reviewVersion`。
- 方案决策必须属于当前 joint.review；答复按题汇总到 joint.answer / 修复协调提示。`confirm:true` 仍为进入修复的必需条件。
- 补充并重新分析只消耗新一轮分析字段，清除旧确认和决策答案；不能启动修复。

## #13 单次重置
- 不新增面向网页或 Agent 的重置接口。仅由一次性本机脚本在精确 issue/runId/项目集合检查、活动会话检查和可验证备份成功后 CAS 写回。
- 失败或版本变化保持原记录；不得删除会话/工作区/分支或运行新会话。
