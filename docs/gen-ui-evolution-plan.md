# Generative UI 演进与流式内联改造计划

> 本文档整理 `montree-chat` 在 Generative UI 方向上的底层演进路线，聚焦两个核心目标：**让组件像文字一样从正文流里自然长出来（消除工具两阶段割裂）**，以及**在宿主收拢主观提示词后由底层协议兜住稳定性、交互闭环与正交分层**。

---

## 1. 背景与核心架构判断

### 1.1 问题根源：传输通道 ≠ 渲染内核

当前 `@yitom/contracts` 与 `@yitom/chat-ui` 的 `GenUI` 虽然拥有完整的 25 种内置组件、零 `eval` 表达式求值引擎与交互回调能力，但受限于单一传输通道（MCP 工具调用 + `montree-present` ID 引用）：

1. 模型必须先暂停正文输出去调工具，等待整份 JSON 参数吐完且工具进入 `completed` 态后，前端才拿到 `PresentGenUi`（见 [`inline-present.ts`](../packages/chat-core/src/inline-present.ts)）。
2. 模型恢复写正文后，再插入已闭合的 ```` ```montree-present ```` ID 围栏（或依赖回合结束时自动附着到气泡底部）。

这导致了两个直观问题：**等待感重**，且**文字与组件呈“两阶段硬拼接”而非从正文流中自然生长**。

与此同时，[`open-ui.tsx`](../packages/chat-ui/src/open-ui.tsx) 提供的 `@openuidev/react-lang` 路线虽然走正文内联流式，但它本身不含组件库、要求整条回复只能是单个 `openui` 围栏（不支持图文混排），且弱模型在专有位置参数 DSL 上更容易写错语法。

### 1.2 演进结论：保留 `GenUI` 内核，升级为双通道 + 2+1 正交体系

- **内核不换**：继续以 `GenUI` 作为声明式 UI 主力引擎（100% 自有代码、跨模型 JSON 稳定、自带 25 组件与零 `eval` 表达式）。
- **通道升级（双通道共存）**：
  - **主通道（正文内联流式 ```` ```gen-ui ```` JSONL）**：模型在 Markdown 正文中直接流式输出逐行 JSON 指令，前端边流边长，覆盖 90% 的自然图文混排展示与轻量交互。
  - **辅通道（工具调用 `render_ui` / `patch_ui`）**：用于先查宿主/后端重数据、需要服务端强校验重试，或对已生成卡片按 `resultId` 做局部增量 Patch 的场景。
- **能力收敛（正交 2+1 体系）**：
  1. **`gen-ui`（声明式卡片）**：覆盖约 80% 的结构化展示、对照、步骤、图表、表单与轻量交互。
  2. **`react-artifact`（自定义代码画布）**：覆盖剩余约 20% 需要自由排版、复杂动画、Canvas/SVG 几何推演与模拟器的场景（`html-artifact` 退居兜底）。
  3. **`mcp-app`（SEP-1865 外部宿主）**：专职承接第三方 MCP Server 提供的 `ui://` 应用。

---

## 2. 已完成的前置基础（当前工作区 `0.2.6` 基础上）

在进入本计划前，以下底座能力已在本地落地（待与后续阶段或前置提交一起整理）：

- **模块化拆分**：[`packages/chat-ui`](../packages/chat-ui/package.json) 已拆分为 `primitives/`、`chat/`、`markdown/`、`gen-ui/`、`artifacts/`、`mcp-app/` 六大领域并开放 `./core`、`./markdown`、`./gen-ui`、`./artifacts`、`./mcp-app` 子路径导出；`ComponentUiCard` 已标注 `@deprecated`。
- **`GenUiCard` 状态与工具调用闭环**：[`gen-ui-card.tsx`](../packages/chat-ui/src/gen-ui/gen-ui-card.tsx) 与 [`gen-ui-types.ts`](../packages/chat-ui/src/gen-ui/gen-ui-types.ts) 已支持 `initialState`、`onStateChange`、按钮 `action: "callTool"`（深解析 `toolArgs` 中的 `{{expr}}` 并回写 `statePatch` / `resultKey`）、`onAction` 与 `renderHeaderActions`。
- **显式任务编排**：[`plan.ts`](../packages/chat-core/src/plan.ts) 与 [`chat-plan-card.tsx`](../packages/chat-ui/src/chat/chat-plan-card.tsx) 已支持将 `AcpPlanEntry` 与真实工具/产物消息关联追踪，并作为 `role === 'plan'` 默认卡接入气泡与活动分组。

---

## 3. 四阶段改造清单

### 阶段 A：宽容解析、Catalog 驱动描述与增量 Patch

**目标**：降低模型手写 spec 的语法门槛与重试延迟，保证工具描述与渲染目录单源同步，支持卡片局部热更新。

| 编号 | 所在包 | 主要目标文件 | 改造内容 |
|---|---|---|---|
| **A1** | `@yitom/contracts` | [`packages/contracts/src/agent/gen-ui.ts`](../packages/contracts/src/agent/gen-ui.ts) | **宽容自动归一化（Forgiving Parser）**：<br>1. **嵌套树自动拍平**：当模型将 `children` 写成嵌套对象数组 `[{ type, props, children }]` 或直接传入单根嵌套对象时，自动生成稳定 ID 拍平为 `elements` 表。<br>2. **高频别名归一化**：兼容常见字段别名（如 `Text` 的 `text`/`content`、`Badge` 的 `text`/`label`、`Select`/`Tabs` 的简写字符串数组），漏写 `root` 时自动选取首个有效根元素兜底。<br>3. **结构化精准诊断**：返回带路径与最小修补提示的 `diagnostics`（如 `elements.chart1.props.series[0]: 缺少 key`），替代笼统拒收。 |
| **A2** | `@yitom/contracts` | [`packages/contracts/src/agent/gen-ui.ts`](../packages/contracts/src/agent/gen-ui.ts) | **Catalog 驱动的纯声明式描述**：<br>1. 去除当前 `GEN_UI_TOOL_DESCRIPTION` 中的主观审美/设计指导文案，改为纯能力、数据结构与约束声明。<br>2. 新增 `buildGenUiToolDescription(catalogMeta?)` 与 `buildGenUiInlinePrompt(catalogMeta?)`，由内置 25 组件元数据与宿主扩展组件声明动态生成描述，消除 `contracts`、`chat-ui` 与宿主之间的漂移。 |
| **A3** | `@yitom/contracts`<br>`@yitom/chat-core` | `packages/contracts/src/agent/gen-ui.ts`<br>`packages/chat-core/src/...` | **增量 Patch 契约与归并（`patch_ui`）**：<br>1. 在 `@yitom/contracts` 定义 `GenUiPatch` 与纯函数 `applyGenUiPatch(spec, patch)`，支持按 `targetId` 局部更新 `title`、`summary`、`state`、`computed` 以及 `upsertElements` / `removeElements`。<br>2. 在 `@yitom/chat-core` 支持同一回合或跨消息按 `resultId` 就地覆盖/归并已有的 `PresentGenUi` 结果，改阈值、加列数据时不必重发整卡。 |

---

### 阶段 B：正文内联流式 `GenUI`（```` ```gen-ui ```` JSONL 通道）

**目标**：让 `GenUI` 卡片无需停下来调工具、无需写两次，直接从助手回复的 Markdown 正文流中按块逐步生长。

#### 协议形态（流式 JSONL，同时兼容闭合整块 JSON 兜底）

```markdown
先看关键指标变化与参数敏感度模型：

```gen-ui
{"meta":{"title":"成本与吞吐估算","summary":"拖动滑块即时重算"}}
{"state":{"qps":120},"computed":{"monthly":"qps * 18"}}
{"id":"root","type":"Stack","children":["kpi","slider","chart"]}
{"id":"kpi","type":"Metric","props":{"label":"月度预估","value":"{{monthly}} 元"}}
{"id":"slider","type":"Slider","props":{"id":"qps","label":"目标 QPS","min":10,"max":500}}
{"id":"chart","type":"Chart","props":{"chartType":"bar","data":[{"name":"基准","value":1200},{"name":"当前","value":"{{monthly}}"}]}}
```

从上面的拐点可以看出……
```

| 编号 | 所在包 | 主要目标文件 | 改造内容 |
|---|---|---|---|
| **B1** | `@yitom/contracts` | [`packages/contracts/src/agent/gen-ui.ts`](../packages/contracts/src/agent/gen-ui.ts) | **流式 JSONL 增量解析器 `parseGenUiStream(raw, { closed })`**：<br>1. **按换行增量合入**：识别 `meta`、`state`/`computed` 与扁平元素行（`{ id, type, props?, children?, visibleWhen? }`），每到达完整一行 `\n` 即更新局部 `GenUiSpec`。<br>2. **半行静默与单行隔离**：尚未写完的最后半行不解析、不报错；单行坏 JSON 仅记录诊断并跳过，不炸毁整张卡片。<br>3. **整块 JSON 兜底**：若围栏内最终是单个完整 JSON（含嵌套树），在闭合时自动走 A1 `normalizeGenUiSpec` 完成归一化渲染。 |
| **B2** | `@yitom/chat-core` | [`packages/chat-core/src/inline-present.ts`](../packages/chat-core/src/inline-present.ts) | **流式图文混排切分器**：<br>1. 扩展 inline 切分逻辑，同时识别 `markdown`、已闭合的 `montree-present`（ID 引用）以及**打开即生效的未闭合 `gen-ui` 围栏**（支持转义/嵌套围栏守卫）。<br>2. 保证上文 Markdown 立即落定，中间 `gen-ui` 块原地流式生长，围栏闭合后下文 Markdown 无缝继续流式输出。<br>3. 导出纯函数 `stripInlineGenUiForCopy(text)`，在用户点击「复制回答原文」时将冗长原始 JSONL 替换为简洁摘要或占位。 |
| **B3** | `@yitom/chat-ui` | [`packages/chat-ui/src/gen-ui/gen-ui-card.tsx`](../packages/chat-ui/src/gen-ui/gen-ui-card.tsx)<br>[`packages/chat-ui/src/chat/agent-message-bubble.tsx`](../packages/chat-ui/src/chat/agent-message-bubble.tsx)<br>[`packages/chat-ui/src/chat/chat-ui-context.tsx`](../packages/chat-ui/src/chat/chat-ui-context.tsx) | **`GenUiCard` 流式态与气泡原生接线**：<br>1. `GenUiCard` 新增 `streaming?: boolean`：利用 `renderGenUiElement` 对缺失子节点返回 `null` 的既有容错逐块显现已到达元素；流式期设置 `inert={streaming}` 与 `aria-busy={streaming}`，空元素阶段展示轻量骨架，有元素后在卡底提示“正在构建组件…”。<br>2. **状态定型守卫**：流式期间持续同步新到达的 `state` 行，闭合定型后才锁定初始态交由用户交互。<br>3. `AgentMessageBubble` 原生渲染内联 `gen-ui` 片段，并经 `ChatUiContext` 自动透传宿主注册的 `catalog`、`onCallTool`、`onAction`、`onStateChange`。<br>4. **工程取舍**：内联文本流无法在工具后台静默重试，由 B1 单行隔离 + A1 宽容归一化兜底。 |

---

### 阶段 C：统一 `ChatCardHostBridge` 与会话轻上下文同步

**目标**：对齐 `mcp-app` 的宿主能力模型，让所有卡片形态共用同一套轻量宿主交互与状态上下文同步机制，不再每次拨动控件都烧一轮 LLM 对话。

| 编号 | 所在包 | 主要目标文件 | 改造内容 |
|---|---|---|---|
| **C1** | `@yitom/chat-ui`<br>`@yitom/chat-core` | [`packages/chat-ui/src/chat/chat-ui-context.tsx`](../packages/chat-ui/src/chat/chat-ui-context.tsx)<br>[`packages/chat-ui/src/mcp-app/mcp-app-host.ts`](../packages/chat-ui/src/mcp-app/mcp-app-host.ts) | **抽象统一 `ChatCardHostBridge`**：<br>在 `ChatUiContext` 收敛通用卡片桥接口，同时服务 `GenUiCard`、`ReactArtifactCard` 与 `McpAppCard`：<br>- `onOpenLink(url)`（外链拦截，已有）<br>- `onHostAction(action, payload, meta)`（跳页、打开文件、高亮原文、存为笔记/知识卡片等宿主只读动作）<br>- `onCallTool(req)`（结构化调宿主工具并回填状态）<br>- `onUpdateModelContext(cardId, snapshot)`（轻状态上报，不主动触发新回合） |
| **C2** | `@yitom/chat-session` | `packages/chat-session/src/...` | **会话级轻状态持久化与按需注入**：<br>1. 在线程 store 中按 `cardId` 持久化卡片交互状态快照 `{ cardId, title, state, summary, updatedAt }`，切换线程或重挂载后不丢失。<br>2. 提供纯函数 `formatUiContextForPrompt(snapshots)`，在用户下次发自然语言消息时由宿主按需拼入最新卡片状态摘要。 |

---

### 阶段 D：工具面 2+1 收敛与 `ReactArtifact` 协议加固

**目标**：明确划定 SDK 层与上层宿主（如 Montree 主仓）的职责边界，沉淀稳定契约，避免跨仓耦合。

#### D1. SDK 侧工作（本仓 `@yitom/contracts` + `@yitom/chat-ui`）

1. **旧协议兼容标注与迁移文档**：在 `@yitom/contracts` 中对 `component-ui`（[`component-ui.ts`](../packages/contracts/src/agent/component-ui.ts)）及非通用业务预设正式标注 `@deprecated` 与迁移对照，保持向后兼容解析但引导新接入方统一使用 2+1 体系。
2. **`ReactArtifactCard` 报错标准化与双向桥**：
   - 在 [`react-artifact-card.tsx`](../packages/chat-ui/src/artifacts/react-artifact-card.tsx) 增加结构化错误回调 `onBuildError`（统一区分 `compile` 编译错误与 `runtime` 首帧 `window.onerror`/ErrorBoundary 运行时错误），便于宿主决定展示修复按钮或回传模型做最小修补。
   - 定义 `ReactArtifact` iframe `postMessage` 桥接消息协议，使其内部同样能调用 `ChatCardHostBridge` 的 `hostAction`、`callTool` 与 `updateModelContext`。

#### D2. 宿主侧配合项（如 Montree 主仓，不在本仓修改）

1. 收敛宿主侧重复的 MCP 工具注册（合并重叠的图表/旧卡片入口，只保留正交工具面）。
2. 在宿主自持的 `compileReactArtifact` 离线编译模板中，按需注入主题感知微组件/图表 helper 与上述 `postMessage` 客户端胶水。
3. 精简宿主系统提示词里的主观排版长文案，改为接入 `buildGenUiToolDescription` / `buildGenUiInlinePrompt`，并按能力开关开启 ```` ```gen-ui ```` 正文内联流式通道。

---

## 4. 实施排期与验收门禁

### 推荐分批交付顺序

1. **第一批（Milestone 1：阶段 A + 阶段 B）** ✅ 已在本地工作区落地：
   - `@yitom/contracts`：完成 `normalizeGenUiSpec` 宽容归一化（嵌套拍平、别名归一化、缺省 `root` 推断、结构化 `diagnostics`）、Catalog 驱动纯声明式 `buildGenUiToolDescription` / `buildGenUiInlinePrompt`、`applyGenUiPatch` / `applyPresentGenUiPatch` / `GEN_UI_PATCH_TOOL_INPUT_SCHEMA`，以及流式 JSONL 解析器 [`gen-ui-stream.ts`](../packages/contracts/src/agent/gen-ui-stream.ts)（`parseGenUiStream` / `toInlinePresentGenUi`）。
   - `@yitom/chat-core`：完成流式图文混排切分 `splitInlineContent`（支持未闭合 ```` ```gen-ui ````）、复制剥离 `stripInlineGenUiForCopy`，以及 `mergePresentGenUiMessages` 与 `planInlinePresent` 原地 Patch/同 ID 归并。
   - `@yitom/chat-ui`：完成 `GenUiCard` 流式态与热更新同步（`streaming` / `inert` / 骨架 / 状态防误覆盖）、[`gen-ui-inline-card.tsx`](../packages/chat-ui/src/gen-ui/gen-ui-inline-card.tsx)（`InlineGenUiCard`），以及 `ChatMessageBubble` / `ChatUiContext` / `ChatMessageList` 原生内联接线与上下文透传。
2. **第二批（Milestone 2：阶段 C + 阶段 D SDK 侧）** ✅ 已在本地工作区落地：
   - `@yitom/chat-core` / `@yitom/chat-ui`：新增统一 [`card-host-bridge.ts`](../packages/chat-core/src/card-host-bridge.ts)（`ChatCardUiContextSnapshot` / `formatUiContextForPrompt`）与 [`chat-ui-context.tsx`](../packages/chat-ui/src/chat/chat-ui-context.tsx) 中的 `ChatCardHostBridge`，在 `GenUiCard`、`InlineGenUiCard`、`McpAppCard` 与 `ReactArtifactCard` 上统一消费。
   - `@yitom/chat-session`：`ChatThread` 新增 `uiContextByCardId`，`createChatSessionStore` 新增 `updateCardUiContext` / `clearCardUiContext` / `getUiContextPrompt`（受卡片数与字节预算限制并随快照落盘），`ChatPanel` 自动联动 `cardHostBridge`。
   - `@yitom/contracts` / `artifacts`：为 `component-ui` 与旧版比较结构补齐 `@deprecated` 迁移标注；在 [`react-artifact-actions.ts`](../packages/contracts/src/agent/react-artifact-actions.ts)、[`artifact-frame.tsx`](../packages/chat-ui/src/artifacts/artifact-frame.tsx) 与 [`react-artifact-card.tsx`](../packages/chat-ui/src/artifacts/react-artifact-card.tsx) 完成 `ReactArtifactBuildError` 结构化报错及 `hostAction` / `updateModelContext` / `openLink` / `callTool` 双向沙箱桥接。
3. **后续（阶段 D 宿主侧配合项，在 Montree 主仓等上层应用推进）**：
   - 收敛宿主重复 MCP 工具入口、按需更新宿主 `compileReactArtifact` 模板与纯声明式提示词开关。

### 每一批合入与发版前的强制验收门禁

```bash
bun run typecheck                  # 全包 tsc --noEmit
bun run lint:ext                   # 原生 ESM 相对导入 .js 后缀门禁
bun run test -- --maxWorkers=2     # 全量单测（覆盖流式混排、宽容拍平、增量 Patch、bridge 与状态竞态用例）
bun run build                      # 五包按拓扑序 tsc -b 构建
bun scripts/publish.ts --check     # 校验五包版本号锁步与拓扑序
```
