# Feature Specification: 多项目收集
2026-12-27 · 011-manage-projects
## User Scenarios & Testing *(mandatory)*
### User Story 1 - 管理项目 (Priority: P1)
管理员新建、改名、归档、恢复项目；刷新后身份不变。使用空名称或重名时提示原因。
### User Story 2 - 收集 (Priority: P1)
管理员给两台机器人分别指定项目；各收一条反馈后改绑，旧问题仍归原项目。
### User Story 3 - 查找 (Priority: P1)
处理人按项目与来源、状态组合查找，清除项目后保留其他筛选。非默认项目不触发原仓库流水线。
### Edge Cases
拒绝归档默认或仍绑定的项目；历史问题与未绑定机器人使用默认项目。
## Requirements *(mandatory)*
### Functional Requirements
- FR1 项目有稳定身份、唯一名称，支持上述生命周期，不删除历史。
- FR2 每台机器人最多绑定一个有效项目，允许多台共享，按收到消息时的归属登记。
- FR3 展示问题项目，支持组合筛选，原问题全局编号和状态不变；新项目仅收集与跟踪。
### Key Entities
项目、机器人绑定、带项目归属的问题。
## Success Criteria *(mandatory)*
### Measurable Outcomes
两项目两机器人改绑前后各收集一轮，四条归属全部正确；历史编号保留率 100%；项目切换不改变任何问题；新项目触发原仓库操作为零。
## Assumptions
沿用本地接入，暂不做服务器、成员权限、群路由和多仓库修复。