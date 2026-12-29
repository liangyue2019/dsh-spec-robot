# Implementation Plan: 021-analysis-routing
## Summary
依据[研究](research.md)统一单仓会话归集，按[模型](data-model.md)和[报告契约](contracts/analysis.md)校验候选与当前仓库分工，成功后通过 019 联合入口继续，见[验收](quickstart.md)。
## Technical Context
DSH Node Host、React/TS 面板、本地问题库。复用现有分析会话、宿主工作区登记和联合分析服务。一次纠偏最多启动一次联合分析，无额外分类请求。离线模拟宿主与临时 Git、真实 #13 受控重置。
## Constitution Check
设计前后通过：只用公开服务，保留鉴权和构建守卫、仓库隔离及只读分析；候选限于原机器人和会话的有效范围，报告脱敏并检查绑定会话和轮次。三门、只读 UX 审阅与真实验收分列。
## Project Structure
index.js 组织各阶段挂接、报告校验、状态保护和联合衔接，复用 channels.js、joint.js 与工作区辅助模块；src/client 展示原因及可用动作；test 下补充回归，更新现行文档和构建产物。