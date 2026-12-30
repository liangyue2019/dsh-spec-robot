# Implementation Plan: 多项目联调验收
**Branch**: `025-joint-environment` | 2026-12-30 | [规格](spec.md)
## Summary
复用现有联合协调、批次与独立验证，收紧多项目入口。按项目布局发现环境；管理员在一个参与项目中指定联合测试命令。Host 验证阶段先对全员执行一次，逐仓独立核验，联合与发布门检查同一轮证据。
## Technical Context
Node 22 ESM、TypeScript/React + Ant Design、Windows DSH；沿用问题库及项目配置、runner、Node 离线测试，无新增依赖。只读环境信息限长；一轮一次联调，超时拒绝。
## Constitution Check
设计前后均符合：Host 仅用内置模块与公开服务、鉴权不变；不扩大会话权限；凭据和原始输出不入报告；构建保留 external 与守卫；执行 pnpm test/typecheck/build，文档区分离线和桌面。
## Project Structure
index.js 负责入口与工作区核验；projects.js 保存命令；joint.js/jointModel.js 协调证据与提示；独立模块处理环境发现和执行；src/client 下设置与卡片，test 下模型及冒烟回归。配套研究、模型、契约与验收说明在本目录。
## Complexity Tracking
无宪法例外。