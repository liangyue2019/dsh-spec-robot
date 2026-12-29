# Implementation Plan: 022-structured-plan-review
## Summary
统一单项目和联合方案的业务审阅；技术/环境详情折叠。逐题答案绑定分析或联合轮次，经插件校验后汇总给修复 Agent。#13 仅执行精确备份的单次本机重置。
## Technical Context
- **Language/Version**：Host Node.js 22；客户端 TypeScript 5、经典 React JSX。
- **Primary Dependencies**：当前已声明的自包含依赖；React、ReactDOM 和 Ant Design 由宿主外置。
- **Storage**：本地 `issues.json` 中 `pipeline.review`、`joint.review`、`pipeline.reviewAnswers`、`joint.reviewAnswers`；旧字段兼容。
- **Testing**：`pnpm test`、`pnpm typecheck`、`pnpm build`；临时库的视图、Host 与轮次测试。
- **Target Platform**：DSH Desktop/Web UI 插件。
- **Project Type**：Host/Client 插件。
- **Performance Goals**：本地投影和提交前校验同步完成，不增加页面额外请求。
- **Constraints**：现有鉴权、轮次、项目权限、修复/验证/发布门禁不放宽；不加依赖或改宿主。
- **Scale/Scope**：单项目和联合方案及仅用户指定的 #13。
## Constitution Check
设计前/后通过：只使用公开 Host API；保留鉴权、脱敏、React external 和构建守卫。结构化答复是业务数据，不能代替用户确认。旧方案缺少 review 时从原字段展示且不虚构内容。#13 校验精确轮次/任务集合、先备份、CAS 修改指定记录。
## Architecture Decisions
- 复用既有结构化数据，在客户端纯函数投影成统一审阅模型；单项目使用 pipeline review/spec/plan，联合使用 joint review/summary/contract/tasks，旧记录兼容。
- 用户逐题答案以决策 ID 和选项索引或自定义文本表示；Host 校验当前问题和轮次，再序列化到既有 clarification/answer 以兼容修复 Agent。最终答案仍是不可信数据，不能包含命令来扩大权限。
- 技术详情从当前方案的现有字段读取并默认折叠，不重复存储仓库配置、凭据或原始模型输出。
## Project Structure
- `src/client/Review.tsx`：单项目统一审阅和逐题答复。
- `src/client/JointPanel.tsx`：联合方案审阅和完整项目范围。
- `src/client/types.ts`、`pipelineView.ts`：类型、回退投影和安全序列化。
- `index.js`、`joint.js`、`jointModel.js`：权威验证与当前轮次答案传递。
- `test/pipeline-view.mjs`、`test/smoke.mjs`；仅通过构建生成 `dist/client.js`。
