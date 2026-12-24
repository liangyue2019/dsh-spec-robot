# Contract: `qq_issue_pipeline` 工具（扩展后）

**Feature**: `001-pipeline-spec-verify` | 代码位置：`index.js` 内 `ctx.tools.register({ name: 'qq_issue_pipeline', ... })`（当前 `index.js:2994-3056`）

工具仍是**全局注册**的原始 JSON Schema 工具，参数校验在插件内完成（宪法 I）。本契约是 `qq_issue_pipeline` 的向后兼容扩展：旧参数保留，`action` 增加 `fix_report` 与 `verify_report`，`report` 必须额外提供 `spec` 与 `plan`。

## 1. 请求参数（JSON Schema 摘要）

```jsonc
{
  "type": "object",
  "properties": {
    "id": { "type": "integer", "description": "问题编号。" },
    "action": {
      "type": "string",
      "enum": ["report", "fail", "fix_report", "verify_report"],
      "description": "report=分析完成（必须带 spec+plan）；fail=分析失败；fix_report=修复会话提交逐条实现说明；verify_report=验证会话提交逐条验收结论（不含总体结论）。"
    },
    "summary": { "type": "string", "description": "report/fail 时的分析摘要（沿用旧字段）。" },
    "files": { "type": "array", "items": { "type": "string" }, "description": "report 时的相关文件（沿用旧字段，可带行号）。" },
    "steps": { "type": "array", "items": { "type": "string" }, "description": "report 时的复现/验证步骤（沿用旧字段）。" },
    "note": { "type": "string", "description": "fail 时的失败原因。" },

    "spec": {
      "type": "object",
      "properties": {
        "desiredBehavior": { "type": "string" },
        "acceptanceCriteria": {
          "type": "array",
          "items": {
            "type": "object",
            "properties": {
              "id": { "type": "string", "description": "稳定标识，如 AC-1。" },
              "text": { "type": "string" },
              "verifyBy": { "type": "string", "enum": ["automated", "manual"] }
            },
            "required": ["id", "text", "verifyBy"]
          }
        },
        "nonGoals": { "type": "array", "items": { "type": "string" } },
        "assumptions": { "type": "array", "items": { "type": "string" } },
        "openQuestions": { "type": "array", "items": { "type": "string" } }
      },
      "required": ["desiredBehavior", "acceptanceCriteria"]
    },

    "plan": {
      "type": "object",
      "properties": {
        "rootCause": { "type": "string" },
        "codeEvidence": {
          "type": "array",
          "items": {
            "type": "object",
            "properties": {
              "file": { "type": "string" },
              "line": { "type": "integer" },
              "note": { "type": "string" }
            },
            "required": ["file"]
          }
        },
        "changeScope": { "type": "array", "items": { "type": "string" }, "description": "文件路径、目录或 * / ** glob。" },
        "verificationPlan": {
          "type": "array",
          "items": {
            "type": "object",
            "properties": { "acId": { "type": "string" }, "how": { "type": "string" } },
            "required": ["acId", "how"]
          }
        },
        "risks": { "type": "array", "items": { "type": "string" } }
      },
      "required": ["rootCause", "codeEvidence", "changeScope", "verificationPlan"]
    },

    "fixReport": {
      "type": "object",
      "properties": {
        "implementations": {
          "type": "array",
          "items": {
            "type": "object",
            "properties": {
              "acId": { "type": "string" },
              "implementation": { "type": "string" },
              "evidence": { "type": "string" }
            },
            "required": ["acId", "implementation"]
          }
        }
      },
      "required": ["implementations"]
    },

    "verification": {
      "type": "object",
      "properties": {
        "criteria": {
          "type": "array",
          "items": {
            "type": "object",
            "properties": {
              "id": { "type": "string", "description": "对应 spec 的 AC id。" },
              "status": { "type": "string", "enum": ["pass", "fail", "unverified"] },
              "evidence": { "type": "string" }
            },
            "required": ["id", "status", "evidence"]
          }
        },
        "notes": { "type": "string" }
      },
      "required": ["criteria"]
    }
  },
  "required": ["id", "action"]
}
```

说明：
- 参数 schema 只用于宿主投影与模型约束；**插件内校验才是权威**（`pipelineModel.js` 的 `validateSpec/validatePlan/validateFixReportDraft/validateVerificationReport`）。schema 中省略的长度/数量上限不在 JSON Schema 里重复，统一由校验函数检查并返回可读错误。
- `spec`、`plan`、`fixReport`、`verification` 对象内**未知字段一律忽略**；`analysisId`、`repo`、`baseSha`、`fixCommit`、`fixFiles`、`deviations`、`verdict` 等由插件填写，模型传入会被忽略。
- `verification` 参数**没有** `verdict` 字段；存在也不被读取。总体结论由插件计算。

## 2. 动作语义与权限

| action | 状态前置 | 调用者校验 | 请求必需 | 效果（插件内） |
| --- | --- | --- | --- | --- |
| `report` | `pipeline.status === 'analyzing'` 且 `analysisId` 匹配当前 pipeline | `exec.agent.id === pipeline.analysisAgentId`（若已记录；未记录时保持旧兼容，只要求状态） | `spec` + `plan`，经校验 | 校验通过：写 `spec`、`plan`、`summary`、`files`、`steps`、`finishedAt`、清 `error`；`status='analyzed'`；issue `open→doing`，返回 `{ok:true, summary}`。校验失败：**不改任何状态/字段**，返回 `{ok:false, summary:'规格或计划不合法：…'}`，会话可修正后重试 |
| `fail` | `analyzing` + 代次匹配 | 同 `report` | `note`（缺省给默认原因） | `status='failed'`、`error`、`finishedAt`；不改 issue 状态 |
| `fix_report` | `fixing` + 代次匹配（`fixStartedAt`/`analysisId`） | `exec.agent.id === pipeline.fixAgentId`（若已记录） | `fixReport.implementations` 校验通过 | 只写 `fixReportDraft {implementations, recordedAt}`；**不改 status、不提交**；返回 `{ok:true}` 或非法 `{ok:false, summary}` |
| `verify_report` | `verifying` 且 `verification.fixCommit === pipeline.fixCommit` | **必须** `pipeline.verifyAgentId` 存在且 `exec.agent.id === pipeline.verifyAgentId`；普通会话/分析会话/修复会话一律拒绝 | `verification.criteria` 经格式校验 | 只写 `verificationDraft {criteria, notes, recordedAt}`；**不写 `verification`、不写 verdict、不改 status**；返回 `{ok:true, summary}` 或非法 `{ok:false, summary}` |

其他状态（例如 `analyzed` 后会话再调 `report`、`verifying` 结束后迟到的 `verify_report`、旧代次会话的调用）一律返回 `{ok:false, summary:'当前流水线状态不允许该操作'}` 之类可读说明，且不修改记录。

### 调用者身份

- `execute(args, exec)` 的 `exec?.agent?.id` 是现有插件已依赖的宿主工具上下文形状（`qq_send` 在 `index.js:2914` 使用）。
- spawn 阶段会话时，`controller.resolveAgent(sessionId)` 返回的 `agent.id` 分别写入 `analysisAgentId / fixAgentId / verifyAgentId`（在对应状态写入 pipeline）。
- `verify_report` **必须**严格相等；`verifyAgentId` 缺失（agent 解析失败）时任何 `verify_report` 都被拒绝 → 收尾判 `verify_failed`，不会误判通过。
- `report`/`fix_report` 若 `analysisAgentId`/`fixAgentId` 未记录（解析失败），允许仅按状态/代次接受（保持现有分析兜底）；一旦记录就必须匹配。**实现不得把此兼容扩大到 `verify_report`**。

## 3. 输出与错误

输出 schema 不变（`{ok: boolean, summary: string}`，`additionalProperties:false`，`render` 返回 `summary` 文本）。错误用 `ok:false` + 可读 `summary` 返回，不抛异常（避免打断会话）。可读示例：
- `规格不合法：acceptanceCriteria 至少需要 1 条；AC-1 的 verifyBy 只能是 automated 或 manual`
- `计划不合法：verificationPlan 缺少 AC-2 的验证计划；codeEvidence 至少需要 1 条`
- `修复报告不合法：缺少 AC-1 的实现说明`
- `验证报告不合法：criteria 缺少 AC-2；AC-1 的 evidence 不能为空`
- `当前会话无权写入验证结论`
- `当前流水线状态不允许该操作（analyzing → report 需要 spec 与 plan）`

## 4. 示例

分析完成（合法）：

```json
{
  "id": 12,
  "action": "report",
  "summary": "Dashboard 的 timeRange 只存在组件内存。",
  "files": ["src/client/Dashboard.tsx:42"],
  "steps": ["pnpm test -- dashboard", "刷新页面"],
  "spec": {
    "desiredBehavior": "刷新页面后保留上次选择的时间范围。",
    "acceptanceCriteria": [
      { "id": "AC-1", "text": "重新打开看板时保留上次时间范围。", "verifyBy": "automated" },
      { "id": "AC-2", "text": "首次打开使用默认范围。", "verifyBy": "automated" }
    ],
    "nonGoals": ["不改后端 API"],
    "assumptions": ["localStorage 可用"],
    "openQuestions": ["是否需要跨设备同步？"]
  },
  "plan": {
    "rootCause": "timeRange 只保存在组件内存。",
    "codeEvidence": [{ "file": "src/client/Dashboard.tsx", "line": 42, "note": "useState 写死默认值" }],
    "changeScope": ["src/client/Dashboard.tsx"],
    "verificationPlan": [
      { "acId": "AC-1", "how": "运行持久化用例" },
      { "acId": "AC-2", "how": "运行默认值用例" }
    ],
    "risks": ["localStorage 不可用时回退默认值"]
  }
}
```

修复会话提交实现说明：

```json
{
  "id": 12,
  "action": "fix_report",
  "fixReport": {
    "implementations": [
      { "acId": "AC-1", "implementation": "timeRange 从 localStorage 读取并写回。", "evidence": "Dashboard.tsx:42" },
      { "acId": "AC-2", "implementation": "无缓存值时使用默认范围。", "evidence": "Dashboard.tsx:46" }
    ]
  }
}
```

验证会话提交逐条结论（**不带总体结论**）：

```json
{
  "id": 12,
  "action": "verify_report",
  "verification": {
    "criteria": [
      { "id": "AC-1", "status": "pass", "evidence": "Dashboard.tsx:42 读取 localStorage；插件测试命令退出 0，用例 restore range 通过" },
      { "id": "AC-2", "status": "pass", "evidence": "Dashboard.tsx:46 默认值路径；用例 default range 通过" }
    ],
    "notes": "无偏差文件"
  }
}
```

## 5. 与规格的对应

- FR-001/002/003/008：`report` 的 spec/plan 结构与校验。
- FR-010/011/013：`fix_report` 是修复会话的逐条实现说明，不是验证结论。
- FR-015/018/028：`verify_report` 仅由独立验证会话（agentId 绑定）写 draft；最终 `verification` 只由插件 `finishVerification` 写。
- FR-021/029：缺失/非法报告返回可读错误，收尾按 `failed` 处理。
- FR-030：工具名与既有参数（`id/action/summary/files/steps/note`）保持兼容。
