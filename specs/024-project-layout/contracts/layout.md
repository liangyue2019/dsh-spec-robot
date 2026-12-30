# 目录与项目契约

- `layoutPaths(policy, storePath, defaultRoot, initialize = false)` 返回 `{root, cache, trees, project, environment, legacy}`。计算与初始化分开，禁止按陌生目录内容静默切换版本。
- 已鉴权项目接口：新建按 v2 保存。旧项目切换至新空根需单独确认并提交 `migrateLayout: true`，不接受客户端直接改版本。重复或嵌套绑定、与源仓库重叠、链接、身份不符时拒绝，不覆盖原文件。
- 已鉴权测试环境入口按 `projectId` 读取已保存配置，不接收任意指令或以草稿路径决定归属。检查项目与源码后打开只读方案会话。失败时明确说明原因，不泄露凭据。
