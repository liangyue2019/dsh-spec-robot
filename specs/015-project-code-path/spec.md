# Feature Specification: 项目代码保存路径
015-project-code-path · 2026-12-28
## User Scenarios & Testing
### US1 选择目录 (P1)
新建或编辑项目，填写本机绝对目录，保存再打开仍显示；清空恢复默认。代码来源与保存位置独立。
### US2 执行 (P1)
分析使用指定目录下的独立缓存与问题工作区；两个项目共用父目录不串用。改路径后旧任务继续使用原工作区。
### Edge Cases
相对路径、文件、源仓库内部或不安全的目录不能用于保存；不删除、搬迁旧文件。
## Requirements
### Functional Requirements
- FR1 可选设置、显示并清空，兼容旧项目。
- FR2 仅新一轮分析采用新位置，保留项目隔离和原始代码。
### Key Entities
项目保存根目录、执行快照。
## Success Criteria
### Measurable Outcomes
两项目缓存和工作区均在指定根下且互异，源仓库改动为零，历史目录保留率 100%。
## Assumptions
路径属于运行插件的机器；不移动问题库、附件，不在保存设置时下载代码。