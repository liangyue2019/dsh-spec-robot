# Research: 问题卡牌分析区优化（简述 / 分析详情 / Spec 改动）

**Feature**: 003-card-analysis-layout | **Date**: 2026-12-25 | **基线**: a18d155（002 未合并 main） | **Spec**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md)

本文件记录规划阶段需要敲定、且会影响实现/测试的决策。行号为 2026-12-25 的 HEAD 快照；实现时以 grep 复核。

## R1. `brief.summary` 的长度单位、空白与换行策略

**Decision**

- 必须是字符串；先 `trim()`（JS 默认，去首尾 Unicode 空白/换行）；trim 后必须非空。
- 用 `Array.from(value).length` 计 **Unicode code point**（`'😀'`=1，而不是 `String.length` 的 2）；上限 300。
- 300 通过；301 拒绝，错误消息含「简述最多 300 字」与当前字数；**不静默截断、不入库半成品**。
- 内部空白/换行**保留并计入**，不折叠；`\r\n` 是 2 个 code point；显示用 `white-space: pre-wrap`，不改存储文本。
- JSON Schema 不写 `maxLength: 300`（该关键字按 UTF-16 计量，会误拒 300 个 emoji），只在 description 说明 300 code point；宿主 `validateBrief` 是最终判据。

**Rationale**

- spec FR-001 明确「trim 后 1–300 个 Unicode code point」，`Array.from` 是 Node/浏览器一致、无依赖的 code point 计数方式。
- `trim()` 是 spec 用词；不折叠内部空白避免「存储值 ≠ 校验值 ≠ 显示值」；`\r\n` 不归一化避免偷偷改变模型提交内容。
- 错误信息明确拒绝而非裁剪：spec 要求 301 拒绝并可重报；让模型压缩后重提，简述质量更高。

**Alternatives considered**

- `String.length`（UTF-16 码元）：300 个 emoji 被判 600，与 spec 的 code point 冲突；拒绝。
- 用 `Intl.Segmenter` 按 grapheme cluster 计：更贴近「字」，但 spec 明确 code point，且需要 Intl 实现差异；拒绝。
- 写入时截断到 300：违反 FR-001「不静默截断」，也会让模型不知道超限；拒绝。
- 把内部空白折叠为单空格再计数：规则不透明、会改存储，未采用。
- JSON Schema `maxLength`：只信任 schema 也无必要（Host 仍需校验），且单位为 UTF-16；不采用。

## R2. 新旧 `brief` 形状与 `schemaVersion`

**Decision**

- 新报告写入 `pipeline.brief = { schemaVersion: 2, analysisId, summary, featurePaths, candidates, recordedAt }`；不再有 `analysis` / `direction`。
- 旧 002 记录保留 `schemaVersion: 1` + `analysis` / `direction`，不迁移、不重写；读取与 `startFix` 按**形状**判定兼容（旧字段都在/非空），不依赖 `schemaVersion` 唯一判定。
- `validateBrief(raw,{sddEnabled})` 只校验新报告形状（严格要求 summary）；新增 `validateStoredBrief(brief,{sddEnabled})` 供读取/修复门，同时接受 v2 summary 与 v1 legacy。
- 同一形状的 `featurePaths`/`candidates` 规则复用同一个内部 helper，不复制两套路径校验。

**Rationale**

- `schemaVersion` 递增使存储可审计（新记录明确是 v2），但旧记录仍要靠字段存在性读取（可能有手工/历史记录没有版本号），所以形状判定更稳。
- 新报告与已存记录是两个不同信任场景：报告输入必须用新契约防回退，已存记录要保修复能力。拆两个函数比给 `validateBrief` 加开关更不易误用。
- `startFix` 用 `validateStoredBrief` 后只替换一行调用；后面的路径基准树复核、`sddFix` 授权/重试、清空旧结果全部不变，降低回归面。

**Alternatives considered**

- 让 `validateBrief` 同时接受新旧：新报告会悄悄接受旧形状，与「新报告只用 summary」冲突，也让测试难以锁定契约；拒绝。
- 为旧 brief 做一次性迁移：违反「不得迁移改写」且会改动运行数据；拒绝。
- 缺 summary 时由服务端从旧字段自动生成：等于把旧格式继续合法化，新报告仍可能不带 summary；拒绝。
- 保留 `schemaVersion: 1` 只改字段：字段形状变化却无版本变化，不利于诊断；拒绝。

## R3. 旧 002 兼容的边界（展示 vs 修复）

**Decision**

- **展示**：`briefSummary` 优先用非空 `brief.summary`；否则把旧 `analysis`/`direction`（trim、非空部分按 `analysis`、`direction` 顺序）用中文分号 `；` 拼接，标 `legacy:true`；都没有/旧 001 无 brief → 空（不显示「简述」）。
- **客户端修复门**：`briefIsCurrent` 接受「新 summary 合法（非空、≤300 code points）」或「旧 analysis+direction 都 trim 非空」（沿用 002 客户端仅判非空，不新增长度上限，避免旧记录从可修复变不可修复）。
- **Host 修复门**：`validateStoredBrief` 的旧分支用 002 原规则校验 analysis/direction（非空、≤1000 **UTF-16 码元**，保持旧报告当初的通过集合）并沿用 featurePaths/candidates/sdd 约束。
- **旧 001**：无 `brief`，`briefIsCurrent` 为 false（不能修复，需重新分析），UI 继续旧摘要/规格/计划分支，不显示伪造简述。
- **新报告**只走严格 `validateBrief`，旧-only 形状被拒绝。
- `brief.analysis`/`brief.direction` 的文本**不进入** `sddChanges`、PR 正文或授权逻辑（原本就没有）；修复仍只读 `featurePaths`。

**Rationale**

- spec FR-005 明确旧 002 可读且修复入口不失效、旧 001 不变；旧记录不改写。
- 旧字段长度规则保持原样（UTF-16 ≤1000）是兼容性最强：原来合法的 002 报告全部仍合法。
- 客户端旧规则不新增长度限制，确保旧记录仍显示修复按钮；Host 仍是最终门禁。
- 旧 002 的 featurePaths/candidates 从旧「简述区」迁到新的 Spec 改动视图，是 003 的显式展示变化，不是记录迁移。

**Alternatives considered**

- 旧记录只读、不可修复：违反 FR-005「修复入口不因缺少新字段而失效」；拒绝。
- 旧记录在 UI 显示时把 analysis/direction 当作两个「分析结果/方向」区块：与 003「简述只一句」目标冲突；只派生为单段 compat 简述，旧原文仍是存储事实。
- 旧记录也强制 300 code point 校验（修复门）：旧 002 允许每字段 1000，会把原本可修复的旧记录锁死；拒绝（显示层才截断）。

## R4. 兼容简述的拼接与 300 字截断

**Decision**

- 拼接：`[analysis.trim(), direction.trim()].filter(Boolean).join('；')`。
- 显示裁剪：`points = Array.from(text)`；`points.length <= 300` 原样、`truncated:false`；否则 `points.slice(0, 299).join('') + '…'`，`truncated:true`。即**显示文本（含省略号）总 code point ≤300**。
- 不改存储、不提供悬停全文。
- 同一裁剪函数也用于防御性显示超长的新 `summary`（理论上新校验不会写入 >300）。

**Rationale**

- spec Edge：「旧 002 拼接后的兼容简述超过 300 字时，UI 只显示 300 字以内的可读截断（带省略标记）」；把省略号算入 300 才能字面满足「300 字以内」。
- 中文分号比空格/换行更可读地分隔两个原有字段，且对用户可见的旧文本不做语义改写。
- 不改存储，避免假迁移；`truncated`/`legacy` 返回给 UI／测试，不依赖 UI 自己判断。

**Alternatives considered**

- 300 个字符再追加 `…`（显示 301）：严格说超出「300 字以内」；拒绝。
- 分别截断 analysis/direction 再拼：可能截掉 direction 的全部或拼出超 300；拒绝。
- 折叠空白/换行、按词截断：中文无空格分词，无依赖下收益低；拒绝。

## R5. `briefFeatures` 的迁移

**Decision**

- `briefFeatures(pipeline)` 的返回从 `{analysis,direction,features,candidates}` 改为 `{features,candidates}`（`BriefFeatureDisplay` 项不变，label 仍 修改/新建）。
- 简述文本改由新的 `briefSummary(pipeline)` 提供；`BriefBlock` 只调用前者，features/candidates 只供 Spec 改动派生。

**Rationale**

- 002 把 analysis/direction 放在 briefFeatures 里是为了旧卡默认展示；003 的简述来源有新/旧两种，且不能与 features/candidates 混在同一显示区。拆开后调用方能明确「简述区不含 featurePaths/candidates」。
- 保持函数名与其余过滤/标签语义，测试只需迁移字段断言。

**Alternatives considered**

- 在 `briefFeatures` 上再加 `summary` 字段并保留 analysis/direction：旧字段仍可能被误用默认展示，职责不清；拒绝。
- 保留 `briefFeatures` 旧返回并另加 `briefSummary`：同一份数据两套来源，容易显示旧字段；拒绝。

## R6. Spec 改动视图的数据源、可见性与分组

**Decision**

- 单一派生 `specChangesForDisplay(pipeline)`：
  - 总开关 `pipeline.sdd?.enabled === true`，否则全空（含旧 001 无 sdd、SDD 关闭）。
  - `planned` = 当前 `briefIsCurrent` 的 `brief.featurePaths`（经 `briefFeatures` 映射），`candidates` = 当前 brief 的 `candidates`，`actual` = `sddChangesForDisplay(pipeline)`（当前 analysisId + fixCommit 的 `sddChanges`）。
  - `hasChanges = planned.length>0 || actual.length>0`；`stage` = none/planned/actual/both；`changeCount` = planned+actual 中不同 path 数（不含 candidates）。
  - `candidates` 只在 `hasChanges` 为真时随入口显示；**只有候选不产生入口/区块**；候选不计 changeCount、不进入 planned/actual，不成为授权目标。
  - planned 与 actual 两节独立渲染、不合并/不去重；同 path 可以两节各出现一次。
- UI：详情末尾区块 + 卡片「Spec 改动（N）」按钮打开只读 Drawer，两者传入同一份 `SpecChangesDisplay`。
- 计划节固定提示「计划改动，点击修复后才会写入」；实际节展示 features[].files；候选节文案「候选（未确定，非授权目标）」。

**Rationale**

- spec FR-008 的可见性只看 brief.featurePaths 或当前 sddChanges；「SDD 关闭不显示」要求关掉总开关。旧 001 无 sdd，自然隐藏。
- `candidates` 语义是「未确定、仅展示、永不授权」，所以不能作为持久「涉及 Spec Kit」的证据；spec 只在已查看视图的 Given 中使用候选。把它排除出触发条件可避免误以为已有确定目标。
- 两节独立对照最贴合「分析阶段计划 vs 修复后实际」；合并会出现 path 动作冲突（计划 modify/实际 create 不应同时成立，但坏数据/重试可能），会被误读为当前授权。独立渲染保真。
- `stage` 便于测试与未来 UI 文案；count 取不同 path 数避免同一 feature 在计划+实际重复计数，也明确不含候选。
- `actual` 用既有 `sddChangesForDisplay`，保留 002 的 analysisId+fixCommit 代次过滤；`planned` 用 `briefIsCurrent` 过滤代次/形状。

**Alternatives considered**

- 只要 `sddChanges` 存在就显示：旧 001/关闭 SDD 的坏数据也会显示；拒绝。
- 候选也算 `hasChanges`：会在没有确定目标时显示「Spec 改动」入口，可能被误读为将要写文档；拒绝。
- 合并同名 path（例如 actual 覆盖 planned）：丢失计划/实际对照，也让「计划尚未写入」的提示不准确；拒绝。
- 在 `IssuePanel` 内直接拼数据：无法单测、详情与抽屉易漂移；拒绝。

## R7. 抽屉 vs 弹窗与组件放置

**Decision**

- 用 **antd `Drawer`**，右侧 `width={460}`、`destroyOnHidden`、`placement="right"`，与 `SettingsDrawer.tsx` 一致；`closable={false}` + 自绘标题栏关闭按钮 + 底部「关闭」按钮；`keyboard` 默认（Esc）与遮罩关闭保留。
- 新文件 `src/client/SpecChanges.tsx` 包含 `SpecChangesBlock`（纯展示）与 `SpecChangesDrawer`（壳）；`IssuePanel.tsx` 的 `PipelineBlock` 持有 `specOpen`，按 `specChanges.hasChanges` 决定按钮与 Drawer 的 `open`。
- 不新增依赖：`Drawer` 已在 `SettingsDrawer` 使用，bundle 已包含；不引入 Modal（多一套交互，且不会更小）。

**Rationale**

- spec Assumption 优先复用 SettingsDrawer 风格；Drawer 的既有宿主可点性经验（自绘 ×）比内置 × 更可靠。
- `Block` 抽出可由详情与抽屉复用同一组件/同一份派生，保证「内容同源」；也方便源码契约测试与后续 UI 调整。
- Drawer 已在 bundle 的模块图内（`SettingsDrawer`），加 import 不引入新 antd 组件；Modal 则是另一条组件路径。
- 「关闭按钮或 Esc」：自绘关闭按钮明确可点，Esc/遮罩是 antd Drawer 默认能力；人工 quickstart 复核真实宿主内表现。

**Alternatives considered**

- antd `Modal`：可用但非既有风格，且 spec 未要求；拒绝。
- 打开新页面/新路由：需新路由且违反不新增路由；拒绝。
- 复用 `SettingsDrawer` 本身加 mode：把设置写入通道和只读展示混在一起，风险高；拒绝。
- 浏览器 `window.open`/自建 portal：额外实现与样式，无必要；拒绝。

## R8. 状态归属与 15s 轮询

**Decision**

- `detailsOpen`、`specOpen` 为 `PipelineBlock` 本地 `useState(false)`；不提升到 `IssuePanel`，不进 pipeline/issue 存储。
- 15 秒 `load()` 刷新只替换 `board`，`IssueCard` 以 `issue.id` 为 key，`PipelineBlock` 保持挂载、state 保留；筛选切换导致卸载时重置为默认（预测性行为）。Drawer `open = specOpen && hasChanges`，若刷新后数据消失自动隐藏。
- 打开/关闭/展开/收起不调用任何 action/fetch（`IssuePanel` 仅既有 `load`/`runAction` 有 fetch；新组件无网络调用）。

**Rationale**

- spec Edge 要求「刷新不应重置正在查看的局部详情/弹层状态，或者保持可预测」；组件内 state + 稳定 key 满足。
- 不写存储避免只读展示污染 pipeline；Drawer 不带数据状态，刷新时派生数据自然更新（如实反映最新代次）。
- 状态仅 UI，不引入 reducer/上下文/新依赖。

**Alternatives considered**

- 放在 `IssuePanel` 顶层按 issueId 映射：轮询需维护清理，且筛选卸载时同样会丢；复杂度不必要。
- 用 `useRef`/模块级缓存保持状态：跨会话/重挂载残留，不可预测；拒绝。
- 把状态写进 issues.json：展示不应写数据；拒绝。

## R9. 渲染层如何离线测试（无 React 渲染依赖）

**发现**：仓库 `devDependencies` 只有 `@types/react`/`@types/react-dom`/antd/vite/typescript；`react`、`react-dom` 在 pnpm store 里是传递依赖但不在本包直接可 import（`node -e "import('react')"` → `ERR_MODULE_NOT_FOUND`）；Node 22 的类型剥除不能执行 TSX。**仓内没有任何 React renderer / jsdom / testing-library 测试模式**（grep 无结果）。

**Decision**

- 所有可见性/截断/数据派生逻辑放 `pipelineView.ts` 纯函数，`test/pipeline-view.mjs` 用 Node 直接 import（与现在相同）。
- 组件行为不引入 heavy 依赖；在 `test/pipeline-view.mjs` 追加 **源码契约断言**（`readFileSync` `IssuePanel.tsx`/`SpecChanges.tsx`）：初始 `useState(false)`、`aria-expanded={detailsOpen}`/`aria-controls`、按钮文案、`SpecChangesBlock` 在详情区域末尾且在 Drawer 中、`sddViolations`/fix/verification 在详情外、「Spec 改动」按钮受 `hasChanges` 保护、新组件无 `fetch(`/路由字符串。
- 真实渲染/点击/Esc/轮询保持按 quickstart §3 人工验证，未执行前 STATUS 写「未验证」。
- 不添加 jsdom、testing-library、react-test-renderer 或新 devDependency。

**Rationale**

- 宪法「离线可测」「不新增依赖」优先；不把几百 KB 的 DOM 测试依赖和 React 副本拉进插件仓库。
- 代码结构上把逻辑收进纯函数后，剩余的 JSX 是直接映射；源码断言是防「又放回折叠区/又发起请求」这类结构性回归的最低成本护栏。
- 诚实区分：源码断言 ≠ 真实渲染；由 typecheck + build + 人工补充。

**Alternatives considered**

- 安装 jsdom/testing-library：新依赖与体积，且与「客户端 React 走宿主 external」容易混淆；拒绝。
- 用 `react-dom/server` 从 `.pnpm` 私路径渲染 + 自写 TSX 转译：依赖版本（lock 里 react 19 while types 18）、路径脆弱、非公开测试模式；拒绝。
- 不测组件只测纯函数：无法锁住默认折叠/aria/位置约束；仍保留源码断言。

## R10. 提示词与工具 schema 的语义

**Decision**

- `brief.summary` 语义按 issue kind 在提示词中要求：bug 写根因/疑似根因或影响（可带置信度）；优化写优化方向/目标；不复制验收标准/完整文件清单/长实现步骤；1–300 code point，超限先压缩。
- 明确区分两个 summary：工具顶层 `summary` 仍是「较长分析摘要」，进入「分析详情」；`brief.summary` 是卡牌简述。
- schema 删 `analysis`/`direction`，`required` 为 `['summary','featurePaths']`；不加 JSON Schema `maxLength`；description 写明 300 code point 限制与语义。
- SDD 提示词段（只读资料/路径规则/候选仅展示）保留。

**Rationale**

- spec FR-002/003 要求语义与字段迁移；双 summary 若不区分，模型很可能继续把长分析放进 brief。实际代码里 `pipeline.summary` 已用于「分析详情」，保留其为详情文本符合 spec「长分析摘要仍使用现有 summary」。
- 按 kind 给语义是 spec US1 验收 3 的要求；在现有 `analysisBrief` 已有 `label`（问题类型）可拼接。

**Alternatives considered**

- 在 schema 写 `maxLength`：UTF-16 问题 + 宿主仍必须校验；不写。
- 保留 analysis/direction 作为可选别名：新报告可能继续填旧字段，契约摇摆；拒绝（只读旧记录兼容）。
- 把长摘要与简述合并到一处：spec 要求保留长分析详情；拒绝。

## R11. 不改动的边界与回归验证

**Decision**

- 不改 `startFix` 的授权/路径复核/重试、`watchFixSession` 的 SDD 收尾校验、`publishGate`、`buildPullRequestBody`、`verificationBrief`、`canStartFix`、`panelActions` 的按钮语义、`/qq-bot/*` 路由、配置 schema/settings 计数。
- `publishGate`/`sddChangesAreCurrent` 只读 `brief.featurePaths`（已存形状两种都有），无需改；PR 正文不引用 brief 文本（只有 sddChanges 小节），输出不变。
- 既有 002 测试只迁移 fixture 的 brief 字段，全部断言保持；`test/settings-model.mjs` 不改。

**Rationale**

- spec FR-011 要求状态机/路由/门禁/路径授权/文件保护不变；把改动限制在「新报告必须用 summary」+ 展示层，回归面最小。
- 通过「读取兼容校验器」保住旧 002 修复，不把旧记录拖入新写路径。

**Alternatives considered**

- 顺手改 PR 正文增加简述：违反「PR 正文不变」且超出 spec；拒绝。
- 把 featurePaths 授权改为 summary 派生：无依据；拒绝。
- 新状态/新路由给 Drawer 数据：违反无新路由且不需要；拒绝。

## R12. 文档与构建的更新点

**Decision**

- 实施后更新 `README.md`、`docs/AUTO-FIX.md`、`docs/CONFIGURATION.md`（只加简述/展示语义，无新配置）、`docs/DEVELOPMENT.md`、`docs/STATUS.md`；测试数量/构建体积以 `pnpm test`/`pnpm build` 的实际输出为准（基线 154/154、dist 597 KiB，不能照抄成新值）。
- 002 历史 spec/plan/data-model 不改；当前事实以 003 为准。`docs/STATUS.md` 新增 003 小节，真实 UI 未验证项显式列出。
- `dist/client.js` 仅由 `pnpm build` 生成并提交；不新增 `package.json`/lockfile 变更。

**Rationale**

- 宪法 V「文档真实」与 AGENTS 质量门；用户文档仍描述 002 的 analysis/direction 会误导。
- 002 历史产物是当时设计与评审记录，改写会破坏可追溯性；在 003 与 STATUS 标注 supersedes 即可。

**Alternatives considered**

- 只改代码不改文档：违反 FR-013；拒绝。
- 顺手回写 002 spec/data-model 的字段：历史记录失真且超出范围；拒绝。
- 不重建 dist：浏览器加载旧前端，功能静默缺失；违反宪法 II；拒绝。

## 未决问题 / 用户澄清

无。spec 的 Assumptions 已覆盖：feature 选择 UI 不做、Drawer/Modal 由实现决定、旧 001 不迁移、真实视觉人工验证。本设计没有需要产品决策的新歧义；候选不触发入口、计数口径、省略号计入 300 均为本文明确的可测实现决策。

## 后续修订（2026-12-25，用户反馈 #7）

用户重载后反馈旧 001 记录 #7 仍然很长。原因是它没有 `brief`，前文设计让它绕过统一折叠布局，且 spec/plan 与 fix/verification 区块常显。修订为：旧 001 也使用紧凑布局，简述由旧 `pipeline.summary` 显示层截取（≤300 code point，不重写存储）；旧分析内容进入默认折叠的分析详情；`fixSummary` / `fixReport` / `verification` 移入独立、默认折叠的「修复与验证详情」区；`sddViolations`、`pipeline.error` 和短元数据仍可见。前文「旧 001 无 brief → 空简述」「旧 001 保持旧布局」「fix/verification 始终折叠外」的描述被本次修订取代；语义以 `spec.md` 与 `plan.md` 末尾修订为准。
