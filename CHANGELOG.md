# 更新日志

记录 montree-chat 五个聊天包的变更。

## [0.7.1] - 2026-12-31

- contracts 和 chat-ui 使用 GenUI `^0.2.0`。应用如固定了 GenUI 版本，请同步升级 Core 和 React，并检查锁文件中只解析到一份。

## [0.7.0] - 2026-12-31

- 提供带线程标识的 onDiagnostics，区分原始输入与补丁应用后的状态。输入暂时无效时保留卡片选择，切换线程重新初始化。
- 支持卡片展开、键盘上翻、滚动条拖动时停留在阅读位置。被动布局调整继续跟随，浏览历史时发送问题仍可查看晚到的回复。
- 未完成的流式行在属性稳定时复用已渲染的卡片。

- 内联卡片支持严格计算、闭合后修复、截断策略和带线程及卡片标识的解析回调。支持从 ChatUiProvider、ChatMessageList 到单卡逐项覆盖。
- GenUI Core 和 React 的最低版本升级到 0.1.9，并验证自定义组件的流式渲染和错误恢复。

## [0.6.0] - 2026-12-30

- 聊天 SDK 从 npm 安装独立维护的 `@yitom/genui-core` 与 `@yitom/genui-react`，原有导入路径、线程回调与 Tailwind 扫描目录保持兼容。

- 多卡共享状态下，工具、标题栏与显示值使用同一份状态。已完成卡片收到新 Patch 时更新同域的相关字段。
- 内联与工具提示词说明 `sharedScope`，扁平、嵌套和包装格式均可保留作用域。
- OpenUI 的卡片与整条回复适配器支持可选的 `toolProvider`。默认关闭，流式阶段不调用工具。

## [0.5.1] - 2026-12-23

- 修复默认聊天气泡在分批接收长文本时提前占满高度的问题。正文和展开的思考根据到达节奏、积压量与字素边界逐步显示。历史、停止和结束时立即显示完整原文。
- 吐字与尾字显影共用帧回调，根据浏览器实际帧间隔调整显影级数和更新预算。持续超时后短暂合并更新，负载下降时恢复，空闲时停止请求。支持 CSS Custom Highlight 的浏览器可显示约 90ms 的尾字渐显。
- 流式气泡只缩放背景层，正文保持自然排版。贴底滚动随尺寸变化更新目标，限制大卡片撑开时的滚动速度。上翻阅读暂停跟随，接近顶部时按需加载历史，回到底部后恢复跟随。尊重系统减少动态效果设置。
- 默认聊天气泡的单行纯文本复用正文组件，减少重复解析。复杂标记、宿主自定义段落仍走完整 Markdown 解析，按需处理货币、公式、SVG 图片和页内链接。
- 五包同步更新至 `0.5.1`，公开接口与外部依赖不变。

## [0.5.0] - 2026-12-11

- **ACP v1 协议完备化与聊天交互卡片全面增强**：
  - `@yitom/contracts`：扩展 `AcpAuthMethod` 支持终端认证字段 `args`/`env`；扩展 `AcpContentBlock` 支持 `audio` 与 `resource`（`EmbeddedResource`）；`GenUiSpec` 与 `parseGenUiStream` 新增 `sharedScope` 同消息跨微卡共享状态域字段。
  - `@yitom/chat-core`：`ChatMessage` 与 `ChatFeedEvent` 新增富媒体内容块 `richBlocks`（`image`/`audio`/`resource_link`/`resource`）、内嵌终端引用 `toolTerminalIds`、子会话引用 `toolSessionRefs` 以及多计划标识与 Markdown 计划元数据（`planId`/`planTitle`/`planMarkdown`/`planFilePath`）。
  - `@yitom/chat-session`：`classifyAcpUpdate` 新增 `session-info`、`notice`、`compaction`、`compaction-summary`、`subagent`（同时兼容 ACP v1 官方 `SubagentUpdate` 与厂商扁平形状）结构化意图，并透传富媒体内容块与多计划元数据。
  - `@yitom/chat-ui`：
    - 新增 `MessageGenUiScopeProvider` / `useMessageGenUiScope` 支持同条助手消息内声明相同 `sharedScope` 的多张 GenUI 卡片 0ms 状态联动；
    - 新增 `ChatRichBlocks` 渲染图片、音频、资源链接与内嵌资源；
    - `AgentToolCallCard` 支持可点击 `toolLocations`（`onOpenLocation`）、内嵌活终端槽位（`renderEmbeddedTerminal`）与可跳转子会话链接（`onOpenSubagentSession`）；
    - `BuiApprovalCard` 与 `AgentPermissionCard` 支持多待审批队列分页切换（`< 1/N >`）与切请求防重解锁；
    - `ChatPlanCard` 支持 ACP v1 `PlanMarkdown` 与可点击计划文件路径；
    - `ChatMessageBubble` / `ChatMessageList` 新增用户消息级 `onForkMessage`（从此分叉）与 `onRewindMessage`（回退至此）动作回调。
  - 五个 SDK 包锁步发布为 `0.5.0`。

## [0.4.3] - 2026-12-10

- **修复配额徽章对 `status === 'ok'` 纯用量文案误报「配额异常」**：
  - `@yitom/chat-ui`：`resolveQuotaBadgeSummary` 显式将 `unauthorized` 归入告警状态，并对 `status === 'ok'` 且仅有说明性 `message`（如 OpenCode 本地用量统计）的情况返回中性「用量」徽章，不再误标黄色警告。
  - 五个 SDK 包锁步发布为 `0.4.3`。

## [0.4.2] - 2026-12-10

- **GenUI 流式解析支持多行 JSON 与字符串换行容错，并移除自框 `Grid` 外壳**：
  - `@yitom/contracts`：`parseGenUiStream` 升级为字符串感知的大括号平衡多行 JSON 对象提取器，并自动转义 JSON 字符串字面量内未转义的控制换行/制表符（`\n`/`\r`/`\t`），让模型书写中大型 `SvgVisual` 与多列嵌套 `Grid` 时无需强行压成单行，同时保留流式尾部静默等待与单行坏数据隔离跳过能力；`buildGenUiInlinePrompt` 同步说明支持单行或自然缩进的多行 JSON 对象。
  - `@yitom/chat-ui`：`GenUiCard` 判定 `minimal` 轻壳去外框时，当根为 `Grid` 且所有直接子节点均为自带边框组件（如 `Card`、`Metric`、`SvgVisual` 等）时免套外层 `rounded-xl` 边框，消除多列宫格双边框套娃；含无外框子节点（如 `Text`/`Slider`）或显式 `chrome="card"` 时仍保留原有容器框。
  - 五个 SDK 包锁步发布为 `0.4.2`。

## [0.4.1] - 2026-12-10

- **修复高卡片被动撑高在回合尾包窗口误冻结分页窗的竞态**：
  - `@yitom/chat-ui`：`ChatMessageList.checkNearBottom` 仅在用户真实上翻看历史（滚轮/触摸或上拖滚动条导致 `scrollTop` 上移）时冻结 `chatWindow.start`；当工具卡/图解/iframe 落地被动撑高 `scrollHeight` 且 `scrollTop` 未上移时（含 `prompting` 刚翻回 `false` 的尾包冲刷间隙），不再误冻结分页窗，避免紧随其后到达的助手回复被 `sliceChatWindow` 裁出可见窗外。
  - 五个 SDK 包锁步发布为 `0.4.1`。

## [0.4.0] - 2026-12-10

- **Generative UI v2（Editorial Inline GenUI：流式解析修 Bug、安全内联矢量图 `SvgVisual`、零样板交互增强与 `ReactArtifact` 轻壳化）**：
  - **Phase 1（协议修复与降编写税）**：
    - `@yitom/contracts`：`parseGenUiStream` 引入 `hasExplicitRootId` 标记，修复顺序 JSONL 第 1 行为匿名嵌套容器时静默丢弃第 2+ 行匿名元素的 Bug；`buildGenUiToolDescription` 与 `buildGenUiInlinePrompt` 单源输出 1 行控件 `state` 值类型速查，后者同步放出容器单行内联 `children: [{ type, props }]` 自动拍平说明及 2 个 3–4 行黄金范例（`Segmented + visibleWhen` 与单引号 `SvgVisual`）。
    - `@yitom/chat-ui`：`Stepper`、`Accordion`、`SvgVisual` 加入 `SELF_FRAMED_GEN_UI_TYPES` 消除 `minimal` 轻壳双层套娃边框；`ChecklistComp` 新增 `showProgress`（`>=3` 项默认开启），内建 `已勾 / 总数` 计数与主题微进度条。
  - **Phase 2（既有组件编辑风打磨 + 安全白名单 `SvgVisual`，内置组件 32 → 33）**：
    - `@yitom/contracts`：`GEN_UI_BUILTIN_TYPES` 新增 `'SvgVisual'`，导出 `GenUiSvgVisualProps` 并支持 `code`/`markup`/`content` 属性别名归一化；`Card` 元数据同步支持 `eyebrow`/`tags`/`detail`/`defaultOpen`/`tone`。
    - `@yitom/chat-ui`：`CardComp` 支持编辑风眉标/标签与零样板点击展开 `detail` 详情区，`StepperComp` 收轻内层双框；新增纯函数 `sanitizeInlineSvg`（DOM 白名单重建、剔除 `script`/`foreignObject`/`image`/`use`/`style`/`animate*`/`on*`/外部 URL、隔离内部 `#id` 引用并自动补齐语义 CSS 变量兜底色）与 `SvgVisualComp`（支持 `{{expr}}` XML 安全转义 0ms 驱动）。
  - **Phase 3（`ReactArtifact` 轻壳化与紧凑自适应高度）**：
    - `@yitom/contracts`：`PresentReactArtifact` 与 `PresentHtmlArtifact` 新增可选 `chrome?: 'card' | 'minimal' | 'bare'` 与 `initialHeight?: number`（钳制 `64..640`）。
    - `@yitom/chat-ui`：`ARTIFACT_HEIGHT_MIN` 从 `120` 降至 `64`，`ArtifactFrame` 通过 `assembleSandboxDocument` 在首帧 `<html>` 注入 `data-chrome`（零消费方编译回调签名改动）；`ReactArtifactCard` 移除占高 32px 的 `"交互界面已就绪"` 状态行，实现 `card` / `minimal` / `bare` 三档外壳与 hover/focus-within 极简图标操作条。
  - 五个 SDK 包锁步发布为 `0.4.0`。

## [0.3.5] - 2026-12-09

- **修复 `ChatMessageList` 回合中因平滑滚底或高卡片撑高误冻结分页窗的竞态**：
  - `@yitom/chat-ui`：`ChatMessageList.checkNearBottom` 区分用户主动上翻与非用户上翻（新提问 / 「回到底部」触发的程序化平滑滚底，以及回合流式进行中因高图表/工具卡撑高 `scrollHeight` 且 `scrollTop` 未上移导致的短暂离底），不再在非用户上翻时错误冻结 `chatWindow.start` 而把本轮后续助手回复裁出可见窗外；用户真实滚轮/触摸或向上拖动滚动条仍立即解除程序化滚底并保持阅读位置不抢滚。
  - 五个 SDK 包锁步发布为 `0.3.5`。

## [0.3.4] - 2026-12-09

- **GenUI 轻壳化、免 ID 顺序流式语法与 `ActionChips` 胶囊组件（32 种内置组件）**：
  - `@yitom/contracts`：新增 `GenUiChrome`（`'card' | 'minimal' | 'bare'`）支持全链路透传（`PresentGenUi`、`GenUiPatch`、`parseGenUiStream`、`GEN_UI_TOOL_INPUT_SCHEMA`）；`parseGenUiStream` 支持免写 `root`/`id`/`children` 的极简顺序元素行（自动合成隐式 `Stack`）及显式 `root` 行写坏时的闭合兜底恢复；`GEN_UI_BUILTIN_TYPES` 扩展至 32 种（新增 `ActionChips`），并收紧 `Text` 目录描述仅用于卡片内动态读数/条件短文案，明确常规解释段落留给外层 Markdown。
  - `@yitom/chat-ui`：`InlineGenUiCard` 默认采用 `minimal` 轻壳（单行轻标题 + 桌面端 hover 浮现动作栏、移除工程味组件计数副标题，单自成边框根组件自动去双边框）；流式指示器改为标题旁极轻呼吸微点，闭合零高度跳变；新增 `ActionChipsComp`（支持 `stateKey` 0ms 本地视角切换与自然语句追问提交）。
  - 五个 SDK 包锁步发布为 `0.3.4`。

## [0.3.3] - 2026-12-07

- **GenUI 扩展至 31 种内置组件与 14 种主流零依赖 SVG 图表**：
  - `@yitom/contracts`：`GEN_UI_BUILTIN_TYPES` 新增 6 种高复用原语（`Math`、`Compare`、`Matrix`、`Tree`、`Segmented`、`Quiz`）并导出 `GEN_UI_CHART_TYPES`（14 种图表）；补齐 `Math`/`Segmented`/`Tree`/`Quiz` 高频属性别名归一化与 `GEN_UI_BUILTIN_CATALOG_META` 描述。
  - `@yitom/chat-ui`：`GenUiChart` 拆分 `gen-ui-chart-extra.tsx` 补齐 9 种主流零依赖 SVG 图表（`stackedBar`、`horizontalBar`、`radar`、`scatter`、`heatmap`、`funnel`、`gauge`、`waterfall`、`treemap`），支持 `{{expr}}` 动态数值与悬停读数；新增 `gen-ui-rich-components.tsx` 实现 KaTeX 动态公式 `Math`（`trust: false` 安全渲染）、左右/多列对照 `Compare`、四象限/二维决策 `Matrix`、可折叠选中写态 `Tree`、分段切换 `Segmented` 与 0ms 端侧即时判分/解析 `Quiz`（单选/多选/填空）；`GenUiCard` 同步合入 `ChatUiProvider.genUiCatalog`，使宿主扩展组件同时覆盖工具卡与内联流式卡。
  - 五个 SDK 包锁步发布为 `0.3.3`。

## [0.3.0] - 2026-12-06

- **GenUI 宽容归一化与 Catalog 驱动声明式契约**：
  - `@yitom/contracts`：`normalizeGenUiSpec` 支持单根嵌套树/嵌套 `children` 自动拍平、高频属性别名归一化、缺省 `root` 自动推断与结构化 `diagnostics`；`GEN_UI_TOOL_INPUT_SCHEMA` / `GEN_UI_PATCH_TOOL_INPUT_SCHEMA` 与 `buildGenUiPresentResult` 同步对齐宽容解析；新增 `GEN_UI_BUILTIN_CATALOG_META`、`buildGenUiToolDescription` 与 `buildGenUiInlinePrompt`；单条表达式长度上限扩展至 `1200` 字符。
  - `@yitom/chat-ui`：`evaluateGenUiComputed` 支持任意顺序的 `computed` 依赖互相引用、环保护与变量自遮蔽。
- **正文内联流式 ` ```gen-ui `（JSONL 边说边长）与增量热更新**：
  - 新增 `parseGenUiStream` / `toInlinePresentGenUi`（逐行增量合入、`op: "remove"` 同步清理父 `children`、单行坏 JSON 隔离跳过、闭合整块 JSON 兜底）；
  - `chat-core` 新增 `splitInlineContent` / `hasInlineGenUiFence` / `stripInlineGenUiForCopy`，支持未闭合 `gen-ui` 围栏与 Markdown 实时混排及干净复制；
  - `chat-ui` 新增 `InlineGenUiCard` 与 `GenUiCard` 流式态（`streaming` / `inert` 锁定 / 骨架与尾标 / 非流式期 `patch_ui` 状态防覆写），`AgentMessageBubble` 经 `lazy()` 原生接线，并支持 `renderHeaderActions` 与通过 `mergePresentGenUiMessages` / `applyGenUiPatch` 对工具卡和 `inline-gen-ui-*` 内联卡原地热更新。
- **统一 `ChatCardHostBridge`、会话轻上下文同步与 `ReactArtifact` 双向桥**：
  - `chat-core` 新增 `card-host-bridge.ts`（`ChatCardUiContextSnapshot`、`formatUiContextForPrompt`）；`ChatUiContext` / `ChatMessageList` 新增统一 `cardHostBridge`（`GenUiCard`、`InlineGenUiCard`、`McpAppCard` 与 `ReactArtifactCard` 共用）；
  - `chat-session`：`ChatThread` 新增 `uiContextByCardId`，`createChatSessionStore` 新增值相等短路与原型清洗的 `updateCardUiContext` / `clearCardUiContext` / `getUiContextPrompt`（受 20 卡 LRU 与 4KiB 预算限制），`ChatPanel` 保持 Context 引用稳定并自动联动轻上下文；
  - `ReactArtifact`：`contracts` 新增 `ReactArtifactBuildError` 与双向沙箱消息校验器，`ArtifactFrame` 新增 150ms 上下文限频、4 路工具并发上限及 `window.montreeArtifact`/`window.montreeHost` 桥接，`ReactArtifactCard` 支持标准化 `onBuildError`；同时为历史 `component-ui` 与 `PresentChapterComparison` 标注 `@deprecated` 收敛至正交 `2+1` 体系。
- **`chat-ui` 阶段一模块化重构与子路径出口**：拆分为 `primitives/`、`chat/`、`markdown/`、`gen-ui/`、`artifacts/`、`mcp-app/`、`legacy/`、`headless/` 领域目录，新增 `@yitom/chat-ui/core`、`/markdown`、`/artifacts`、`/mcp-app`（并在 `@yitom/chat` 同步暴露）；抽取共享 `sandbox-html.ts`；将 `GenerativeSubmitPayload` 迁入 `@yitom/chat-core`；新增内置语义化任务卡 `ChatPlanCard` 与 `AcpPlanEntry` 工具/产物关联追踪；优化 `explainToolFailure` 对 GenUI 校验失败及开关关闭的友好提示；完善拓扑构建、`typecheck`/`lint:ext`/`test` CI 门禁与五包版本文档。五个 SDK 包锁步发布为 `0.3.0`。

## [0.2.6] - 2026-12-05

- 新增可选的 `@yitom/chat-ui/open-ui` 和 `@yitom/chat/open-ui` 入口。聊天宿主可以使用自己的组件库渲染流式 OpenUI Lang 回复。
- 卡片支持本地状态联动和宿主动作回调。普通 Markdown 沿用现有正文渲染，无效卡片显示回退内容。
- 补充宿主生成 OpenUI 提示词的接入示例。五个 SDK 包同步发布为 0.2.6。

## [0.2.5] - 2026-12-05

- **chat-ui：`GenUiCard` 支持 `bare` 与 `zoomable` 控制**：新增可选 `bare?: boolean`（无外层标题栏与卡片边框的轻量嵌入模式，且默认关闭放大弹层）与 `zoomable?: boolean`（传 `false` 可跳过 `ArtifactZoomSurface` / `createPortal`，兼容服务端 `renderToStaticMarkup` 与桌面原生窗口叠加场景）。
- **chat-session：审批 `requestId` 兼容 `string | number`**：`ChatPendingPermission.requestId`、`ChatTransportPort.respondPermission`、`ChatSessionStore.clearPermission` 与 `mapPermissionRequest` 同步放宽为 `string | number`（完全向后兼容 `number`）。
- 全部 `@yitom/*` 锁步升级到 0.2.5。

## [0.2.4] - 2026-12-05

- **chat-core：支持已闭合 `montree-present` 围栏流式即嵌**：流式回答中已闭合的展示围栏即可就地嵌入呈现结果，无需等待整回合结束。
- **chat-ui：`GenUiCard` 新增标题栏实时动作槽**：新增 `renderHeaderActions({ result, state, resolvedState })` 与 `onOpenInPane`，宿主可在标题栏右侧接入状态感知动作按钮或副屏打开能力。
- 全部 `@yitom/*` 锁步升级到 0.2.4。

## [0.2.3] - 2026-12-05

- **contracts & chat-ui · 新增 6 类非 BI 原生 GenUI 组件与安全行内格式**：`GEN_UI_BUILTIN_TYPES` 扩展至 25 种，新增 `Stepper`（交互式分步演进）、`Accordion`（折叠深挖）、`FlipCard`（知识翻卡）、`Diagram`（卡片内原生 Mermaid 图解，经 `ChatUiContext.renderMermaid` / `GenUiCard.renderMermaid` 注入宿主渲染器）、`Switch`（布尔开关）与 `KeyValue`（键值对照网格）；`Text` 等组件文本支持安全的行内 `**粗体**`、`*斜体*` 与 `` `行内代码` ``；精简并重塑 GenUI 工具与图解指南描述，解除图表导向限制。
- **chat-core & chat-ui · 展示结果自动归入主回答与防吞解析**：`planInlinePresent` 自动将同一回合内未写 `montree-present` 围栏的 `MontreePresentResult` 归入已完成的主回答气泡（`inline-present-auto`），并将对应工具调用折叠进「工作记录」避免回答外残留重复卡片；支持 `montree-present` 围栏直接嵌入 `diagramId`；`classifyToolResultKind`、`enrichToolMessageWithPresentResult`、`hasBusinessResult` 同时检查 `toolName` 并通过 `extractPresentJsonEnvelope` 剥离运行时封装头。
- 全部 `@yitom/*` 锁步升级到 0.2.3。

## [0.2.2] - 2026-12-05

- **全部包 · Tree-shaking 与轻量 `gen-ui` 子路径入口**：`@yitom/contracts` / `@yitom/chat-core` / `@yitom/chat-session` 声明 `"sideEffects": false`，`@yitom/chat-ui` / `@yitom/chat` 声明 `"sideEffects": ["*.css"]`；新增 `@yitom/chat-ui/gen-ui`（及 `@yitom/chat/gen-ui`）独立导出 `GenUiCard` / `DEFAULT_GEN_UI_CATALOG`，只接 GenUI 的宿主不再拉入 Streamdown / Shiki / Mermaid 分包。
- **chat-ui：`ChatMarkdown` / `ChatUiProvider` 正文与链接扩展口**：支持 `transformChildren` / `transformMarkdownChildren`（作用于 `p`/`li`/`td`/`th` 正文文本，不触碰 `code` 与 `a`，可做时间戳引用跳播等增强）、`components` / `markdownComponents`、`urlTransform` 与 `controls` / `markdownControls`，以及通过 `ChatUiContext` / `ChatMessageList` 下传 `renderMarkdown` 自定义 Markdown 渲染器。
- **chat-ui：`ChatComposer` 宿主交互扩展口**：新增 `ref: ChatComposerHandle`（`focus()` / `textarea`）、`hasAttachments`、`headerSlot`、`attachmentsSlot`、`onPaste` / `onPasteFiles`、`onKeyDown`、`onModifierEnter`（支持 `Ctrl+Enter` 插队）、`enterBehaviorWhileRunning`（`'steer' | 'submit'`）、`submitLabel` / `submitIcon` / `hideDefaultSend`。
- **chat-ui / chat-session：`ChatMessageBubble` / `ChatMessageList` / `ChatPanel` 助手正文与复制控制槽**：新增 `renderAssistantBody`（可插入结构化块、证据卡或错误提示卡，返回 `null` 回退默认 Markdown）与 `getCopyText`（定制复制文本或返回 `null` 隐藏复制按钮）。
- 全部 `@yitom/*` 锁步升级到 0.2.2。

## [0.2.1] - 2026-12-05

- **chat-ui：`GenUiCard` 端侧 0ms 响应式联动与截断输出恢复**：新增零 `eval` / 零 `new Function` 表达式求值引擎 `gen-ui-expr.ts`，支持衍生指标、条件显隐与图表联动；新增纯 SVG 图表组件 `GenUiChart` 与顶栏紧凑配额徽章 `ChatQuotaBadge`；增强截断/包装 JSON 展示结果的容错恢复。
- **chat-ui & chat-session：`ChatComposer` 与 `ChatPanel` 体验扩展**：`ChatComposer` 支持 `/` 斜杠命令补全与运行中 `onSteer` 中途引导；`ChatPanel` 支持 `headerTitle`、`statusBadge`、`headerActions`、`commands`、`onSteer` 等扩展能力。
- 全部 `@yitom/*` 锁步升级到 0.2.1。

## [0.2.0] - 2026-12-05

- **架构收敛（去阅读器/桌面域耦合）**：移除 `packages/annotations`、`packages/reader-core`、Montree 桌面 IPC/阅读器契约及批注提议卡片（迁回 `montree` 主仓）；`chat-core` 新增 `enrichToolMessage` / `finalizeMessages` 扩展钩子，`chat-session` 新增 `transformThreadMessages`，`chat-ui` 新增 `renderToolOverride` / `renderToolFailureGuide` / `renderMessageExtras` / `isPromotedMessage` 通用扩展槽。
- **声明式 GenUI 卡片与 SEP-1865 MCP Apps Host**：`contracts` 与 `chat-ui` 新增 `GenUiCard` / `GenUiCardLazy` 及 19 类基础组件目录，以及隔离 iframe + JSON-RPC 2.0 桥接的 `McpAppCard` / `McpAppCardLazy`。
- **Markdown 流式优化**：`ChatMarkdown` 新增增量前缀规范化缓存、按需 `code`/`math`/`mermaid` 插件子集与 Mermaid 流式占位兜底。
- 全部 `@yitom/*` 锁步升级到 0.2.0。

## [0.1.26] - 2026-10-22

- **chat-ui：`ChatMarkdown` 不再覆盖外层链接拦截**：此前每个 `ChatMarkdown` 都用自己的（未传时为空）`onLinkClick` 包一层 Provider，把 `ChatMessageList` 传入的宿主拦截覆盖掉，导致经列表接入的宿主收不到链接点击、webview 就地导航。现在未传时继承外层。新增单测。
- **chat-core：批注提议快照按 toolCallId 关联**：`attachMarkProposalsToCurrentTurn` 支持 `toolCallId`（参数或快照 JSON 的 `toolCallId` / `_meta.toolCallId`），只挂到同一调用、无匹配不乱挂；无 id 时优先已回显同一结果的调用，最后才退回最新一条，并行多次提议不再串卡。新增单测。
- 全部 `@yitom/*` 同步升级到 0.1.26。

## [0.1.25] - 2026-10-22

- **chat-ui：聊天气泡内批注提议「采用并保存」写库并带上用户改稿**：`ChatMessageBubble` / `ChatMessageList` 新增 `onAdoptMarkProposal(proposal, note)` 与 `onMarkProposalError`。`note` 是用户在卡片里编辑后的文本；写库成功才落定 adopted，失败保持待确认并回传错误。批量列表采用时同样使用改后的批注。新增单测。
- 全部 `@yitom/*` 同步升级到 0.1.25。

## [0.1.24] - 2026-10-22

- **contracts · 新增快照资源 `text-propose`**：`MontreeSnapshotResource` 并入 `'text-propose'`（Montree AI 修改建议：Agent 提议的文本修改先待用户审阅），桌面端不再需要类型断言。

## [0.1.23] - 2026-10-21

- **chat-ui · 流式结束不再替换已显示正文**：Streamdown 只要全文出现脚注 `[^x]` 就把整篇退化为单块，回答尾部一到脚注，前面所有块都会以新 key 重挂载（DOM 被替换、动画重放、选区丢失）。新增 `parseMarkdownIntoStableBlocks`：脚注之前的块保持原索引，只把首个含脚注的块到文末合并，脚注引用与定义仍同块配对。
- **chat-ui · 上滑看历史时发送不抢滚动**：恢复用户上翻意图跟踪（可信滚轮/触摸），离底阅读时发送新消息不再拉回底部，只把冻结窗口向后扩到最新让新提问可见；回到底部、向下滚到底或点「回到底部」后恢复跟随。
