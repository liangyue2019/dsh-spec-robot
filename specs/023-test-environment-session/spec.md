# Feature Specification: 测试环境方案会话

## User Scenarios & Testing
### User Story 1 - 一键咨询（P1）
项目维护者在测试命令旁点击「搭建测试环境」，即使命令为空也进入独立新会话，无需重复填写仓库信息。独立验收：以有项目说明的仓库点击一次，核对首条请求及项目。
### User Story 2 - 根据现状规划（P2）
未安装 Docker 时，维护者能看到哪些工具缺失、如何选择替代方案和验证结果。独立验收：以缺少项目说明的仓库检查降级提示。
### Edge Cases
源不可用时不跳错项目；重复点击、跳转失败有反馈。
## Requirements
### Functional Requirements
- FR-1 入口紧邻测试命令，创建后自动打开新会话并发出请求，不保存设置。
- FR-2 首轮仅请求基于项目说明、依赖、本机工具和 Docker 可用性提出搭建、启动、测试、清理建议；未知项明确列出，不安装或运行项目。
- FR-3 创建期间防重复，失败可诊断，不暴露凭据。
### Key Entities
当前项目来源、独立的方案会话。
## Success Criteria
### Measurable Outcomes
一次有效操作对应一个新会话、一条初始请求、零次配置写入；缺说明时仍给出待确认项。
## Assumptions
使用宿主已有会话能力；实际搭建需要用户后续决定。
