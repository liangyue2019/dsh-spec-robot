# Implementation Plan: 测试环境方案会话

**Branch**: `023-test-environment-session` | **Date**: 2026-12-30 | **Spec**: [spec.md](spec.md)

## Summary
测试命令旁增加独立按钮。受保护的 Host 入口复用项目来源校验，为当前仓库发起只读方案会话；客户端按返回的会话身份跳转。首轮请求区分已知环境和待确认项，不实际搭建。

## Technical Context
Node 22 ESM、TypeScript/React 18、Ant Design 5、DSH 公开服务。无新增依赖、配置项或持久化表。按次请求，投递后即跳转，无需等待模型输出。离线模拟服务，另做桌面交互检查。

## Constitution Check
研究前及设计后均通过：服务就绪后注册鉴权路由；仅使用公开服务，保持 React external；仓库内容不可信，不传凭据，不执行项目脚本，不进入修复流程。构建守卫、离线测试和未验证事项披露不变。

## Project Structure
- 设计：[选型](research.md)、[模型](data-model.md)、[契约](contracts/session.md)、[验收](quickstart.md)。
- `index.js`：来源检查、会话与投递。`src/client/ProjectEditor.tsx` 及客户端辅助层：按钮、状态与跳转。
- `test/` 覆盖成功和失败；`dist/client.js` 只经构建生成；更新 `README.md`、`docs/STATUS.md`。
