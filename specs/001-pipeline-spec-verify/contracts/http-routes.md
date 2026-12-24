# Contract: `/qq-bot/*` HTTP 路由与面板数据

**Feature**: `001-pipeline-spec-verify` | 代码位置：`index.js` 的 `registerWebRoutes`（当前 `index.js:2564-2758`）

**不新增任何路由**。所有路由仍只在 `ctx.inject(['webServer'], registerWebRoutes)` 中注册，继续受宿主登录令牌保护（宪法 I/IV）。变化只有：
1. `GET issueRoute`（默认 `/qq-bot/issues`）响应里的 `pipeline` 多了可选字段（透传，不裁剪）；
2. `POST /qq-bot/publish` 的请求体多了一个可选 `confirm` 布尔字段；
3. `POST /qq-bot/analyze`、`POST /qq-bot/fix` 的响应语义受新门禁影响（请求体不变）。

## 1. `GET /qq-bot/issues`（`issueRoute`）

响应结构不变：

```jsonc
{
  "nextId": 13,
  "issues": [
    {
      "id": 12,
      "status": "doing",
      "title": "…",
      "pipeline": {
        "status": "verify_partial",
        "analysisId": "…",
        "spec": { /* AnalysisSpec，见 data-model.md */ },
        "plan": { /* AnalysisPlan */ },
        "fixReport": { /* FixReport */ },
        "verification": { /* VerificationResult，含 verdict 与逐条 criteria */ },
        "publishApproval": { "analysisId": "…", "fixCommit": "…", "confirmedAt": 1766500200000 },
        // 旧字段仍存在：summary/files/steps/fixSummary/fixFiles/fixCommit/prUrl/…
      }
    }
  ],
  "storePath": "…/issues.json",
  "autofix": { "enabled": true, "ready": true }
}
```

- 新字段全部可能缺失（旧记录）；**客户端必须容错**，不得因缺 `spec/plan/verification` 抛错或隐藏旧摘要。
- `autofix` 结构不变（`enabled`, `ready`）。
- `/qq-bot/media` 静态路由、`/qq-bot/autofix/check` 探测路由不变。
- 面板可用的派生信息（按钮显隐）不在响应里新增字段，由客户端 `src/client/pipelineView.ts` 的 `panelActions(pipeline, autofixReady)` 从 `pipeline` 计算，规则见 §5。

## 2. `POST /qq-bot/analyze`

请求：`{"id": N}`（不变）。响应（不变形状）：`{ ok: true, sessionId, ref, worktree, baseBranch }` 或 400 `{ ok:false, message }`。

行为变化（仅门禁）：
- 允许在未发布且非进行中状态重新分析（新 `analysisId`、清空旧 spec/plan/fix/verification）；已发布（`prUrl/prNumber/pr_ready/publishedAt`）返回 400 + 可读原因；工作区有未提交改动仍返回 400「工作区有未提交的改动」。
- 仍受 `autoFix.enabled`、`repoUrl` 配置检查。

## 3. `POST /qq-bot/fix`

请求：`{"id": N}`（不变）。响应：`{ ok: true, sessionId, branch }` 或 400 `{ ok:false, message }`。

行为变化（仅门禁）：`startFix` 需要当前 `analysisId` 的有效 `spec+plan`；无结构化规格/计划的旧 `analyzed` 记录返回 400，`message` 明确「缺少结构化规格与计划，请重新分析」；`verifying/verified/verify_partial/pr_ready/fixing` 等返回进行中/状态不允许；`analyzing` 等维持旧提示。旧 `fixed`（有 spec/plan）允许重试修复。

## 4. `POST /qq-bot/publish`（**有请求字段扩展**）

请求：

```jsonc
{ "id": 12, "confirm": true }   // confirm 可选；缺省 false
```

- 兼容旧请求 `{"id": 12}`：`analysisId+fixCommit` 对应的 verification 为 `verified` 时照常发布；对 `verify_partial` 会返回 `needsConfirm` 而**不会**发布。
- `confirm: true` 只对 `verdict === 'partial'` 有意义；`verified` 不需要也不依赖它；`failed`/缺失/过期 verification 传了也没用（仍拒绝）。
- 该字段由面板「确认并发布（部分验证）」按钮发送；`qq_autofix action=publish` 工具调用**永远不带确认**。路由仍要求已登录，未鉴权请求不会进入 handler（宿主令牌保护，同现有）。

成功响应（200）：

```jsonc
{ "ok": true, "prUrl": "https://github.com/…/pull/2", "branch": "fix/issue-12", "number": 2 }
// compare-link 模式没有 number：{ "ok": true, "prUrl": "https://github.com/…/compare/…", "branch": "fix/issue-12" }
```

失败响应（400/500，`ok:false` + `message`；可选 `needsConfirm`）：

| 情形 | HTTP | body 关键字段 |
| --- | --- | --- |
| 无 fixBranch/fixCommit | 400 | `{ ok:false, message:'还没有可推送的修复提交' }` |
| verification 缺失/过期/不匹配 | 400 | `{ ok:false, message:'缺少与当前修复提交匹配的验证结果，请先完成验证（重新修复）' }` |
| verdict = failed | 400 | `{ ok:false, message: 包含失败原因 }` |
| verdict = partial 且未确认/无匹配 approval | 400 | `{ ok:false, needsConfirm:true, message:'部分验证结果需要显式确认后才能发布' }` |
| 发布正在进行 | 400 | `{ ok:false, message:'发布正在进行中' }` |
| push/API/凭据失败 | 400 | `{ ok:false, message: 可读原因 }`；pipeline 保持 `verified`/`verify_partial` 并写 `error` |
| 已有 `prNumber && prUrl`，或 `pr_ready && prUrl && prMode !== 'api'` | 200 | 幂等返回既有 `{ok:true, prUrl, branch, number?}`（**早于验证检查**，保护旧记录） |

副作用：成功写 `prUrl/prNumber/publishedAt`、状态 `pr_ready`，issue 状态（`done` 除外）→ `review`；partial 确认时写 `publishApproval`。失败**不 push、不建 PR**。

## 5. 面板动作契约（`src/client/pipelineView.ts`）

`panelActions(pipeline, autofixReady)` 返回 `{ analyze, fix, publish, confirmPartial }`；`IssuePanel` 的按钮严格照此渲染（Host 端 `startAnalysis/startFix/publishFix` 仍是最终守门）。

| pipeline 情况 | analyze | fix | publish | confirmPartial |
| --- | --- | --- | --- | --- |
| 无 pipeline | `autofixReady` | false | false | false |
| `preparing` / `analyzing` | false | false | false | false |
| `analyzed` 有当前 spec+plan | true（重新分析） | true | false | false |
| `analyzed` 旧记录无 spec/plan | true（重新分析） | **false** | false | false |
| `fixing` / `verifying` | false | false | false | false |
| `fix_failed` 有 spec+plan | true | true | false | false |
| `fix_failed` 旧记录无 spec/plan | true | false | false | false |
| `verify_failed` | true | true | false | false |
| `verified`（未 `pr_ready`，有 fixBranch/fixCommit 且 verification 当前） | false | false | **true**（「提交 PR」/重试） | false |
| `verify_partial`（verification 当前） | false | false | true | **true**（「确认并发布」） |
| `fixed` 旧记录，无当前 verification | true（未发布） | 有 spec/plan 时 true，否则 false | **false** | false |
| `fixed` 且有当前 verification？（新流程不产生，防御） | 同 canStartAnalysis | 同 canStartFix | 仅当 verification 当前且 verdict verified/partial 时按状态显示 | 同左 |
| `pr_ready` | false | false | false（显示已有链接） | false |
| `failed` | true（重新分析） | false | false | false |

注释：
- `verificationIsCurrent` 在客户端核对 `verification.analysisId === analysisId && verification.fixCommit === fixCommit`；不满足时 `verified/verify_partial` 也不显示可用发布按钮。
- 分析按钮标签：当 pipeline 已存在且不是 `failed` 时显示「重新分析」；`verifying` 期间分析/修复/发布全部禁用并显示「验证中」。
- `verify_partial` 的确认发布调用 `/qq-bot/publish` 时带 `{id, confirm:true}`；`verified` 的发布按钮只带 `{id}`。
- 旧记录（`pr_ready` 有旧 `prUrl`）照常显示链接；没有 `verification` 时不渲染验证区块、不报错。
