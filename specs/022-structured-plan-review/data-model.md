# 方案审阅模型
## 审阅内容
可选 `Review`：
- `need`：需求理解，短文本。
- `effects[]`：用户可见效果。
- `steps[]`：实施步骤。
- `assumptions[]`：默认假设。项目分工依实际任务投影，不接受模型重写归属。
- `decisions[]`：`{id,question,options:[{label,impact?}],recommendedIndex,required:true}`；推荐只是建议。
- `criteria[]`、`risks[]`。技术和环境来自正式快照，不由模型提供。
- 技术详情、执行环境只在折叠区呈现，不复制敏感仓库配置。

## 持久化与兼容
- 单项目为 `pipeline.review`，当前轮由 `pipeline.analysisId` 绑定。
- 联合为 `joint.review`，当前轮由 `joint.runId` 绑定。
- 决策答案为有序 `{id,choiceIndex?,customText?}` 数组，单项目审阅状态为 `pipeline.reviewAnswers`，联合为 `joint.reviewAnswers`；提交时按问题 ID 汇总编码为现有 `clarification` 或 `answer`，限制仍为 1000 UTF-16 单元。
- 旧数据没有 `review` 时从 `spec.desiredBehavior`、`spec.acceptanceCriteria`、`spec.assumptions`、`spec.openQuestions`、`plan.changeScope` 和联合旧文本投影；不为历史生成推荐项或假造字段。
- `spec.openQuestions[]` 或 `joint.questions[]` 必须与 decisions 逐序对应且 required=true；不对应的响应作为非法报告拒绝。无问题用空数组。确认修复须逐项完成；重新分析可带部分选择及原题语境，不传递授权。

## 有界校验与状态
- `id` 必须在本轮决策集合中唯一；选项非空，推荐索引为合法的零基索引。
- required 决策逐项回答；选择必须在选项范围内，自定义文本经 secret scrubbing、非空且长度限制，不能同时提交选择与自定义答案。
- 保存时复核问题状态、analysisId/runId、项目集合、方案内容版本，过期时不执行。
- 重新分析生成新轮并清除旧答案/确认。仅确认按钮可进入修复；分析补充按钮只重新分析。
- #13 完整旧对象先备份。仅清除目标执行状态、pipeline、joint、updatedAt，父子恢复 open；用 jointHistory 留存工作区 ID、目录、上一轮序号和历史主会话，下一轮复用后清除，不继承确认。
