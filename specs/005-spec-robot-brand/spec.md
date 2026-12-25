# 005 DSH Spec Robot：展示名与项目名称

1. 项目标识写作 `dsh-spec-robot`，插件中英文标题、设置抽屉和安装文档统一显示 DSH Spec Robot，说明目前只接入 QQ。
2. 包名 `@local/dsh-plugin-spec-robot`，行 ID 与 Host 名称 `dsh-spec-robot`；设置抽屉和配置页使用同一新行。构建产物按包名注册。
3. 日志、Git 作者、User-Agent、面板前缀、受鉴权路由前缀及数据目录统一为 `dsh-spec-robot`；三个核心工具以 `spec_robot_` 开头，三个 QQ 工具以 `spec_robot_qq_` 开头，流水线提示同步。保留 QQ 平台凭据变量。不提供旧名别名。
4. 停用后迁移本机，保留问题、媒体、Git 工作树与配置；仅更新结构化路径，备份可回退，不改远端或触发修复。
5. 真实 UI 检查与离线质量门分开记录。
6. 通用面板的 CSS 变量和验收行类名以 `spec-robot-` 命名；空状态不限定渠道，配置摘要明确品牌和当前 QQ 接入方式。窄屏布局不变。
