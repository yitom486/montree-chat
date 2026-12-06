# 更新日志

记录 montree-chat 各包（`@yitom/*`，五包锁步发布）的主要变更。

## [未发布]

- **工程与发版护栏加固**：`scripts/publish.ts` 改为显式拓扑序发布并校验五包锁步版本及 `pkg-v*` tag 一致性（支持 `--check` 预检）；`.github/workflows/publish.yml` 补充 `typecheck`、`lint:ext` 与 `test` 门禁。
- **依赖与无障碍修复**：统一 `chat-ui` / `chat-session` / `chat` 的 `react`/`react-dom` peer 范围为 `^19.2.0`；为 `@yitom/chat` 补齐可选 peer `@openuidev/react-lang`；`styles.css` 在 `prefers-reduced-motion: reduce` 下同步停止 `.chat-shimmer-text` 动画；`chat-markdown.test.ts` 长文性能用例显式设置 `15_000`ms 超时以匹配 `CHAT_PERF_BUDGET_MS=6000`。
- **`chat-ui` 阶段一模块化重构**：
  - 将 `packages/chat-ui/src/` 按功能拆分为 `primitives/`、`chat/`、`markdown/`、`gen-ui/`、`artifacts/`、`mcp-app/`、`legacy/` 与 `headless/`；
  - 新增细粒度子路径出口 `@yitom/chat-ui/core`、`/markdown`、`/artifacts`、`/mcp-app`（并在 `@yitom/chat` 同步暴露 `./chat-ui/core`、`/markdown`、`/artifacts`、`/mcp-app`）；
  - 将 `GenerativeSubmitPayload` 迁入 `@yitom/chat-core`、解除 `ChatUiContext` 对 `streamdown` 的类型耦合、抽取共享沙箱组装器 `sandbox-html.ts`、将 `gen-ui-catalog.tsx` 拆分为助手与布局/展示/输入三组文件，并为旧卡 `ComponentUiCard` / `ComponentUiCardLazy` 标注 `@deprecated`。
- **GenUI 状态持久化与 `callTool` 闭环**：`GenUiCard` 新增 `initialState`、`onStateChange` 与 `onCallTool`（支持 `Button(action: "callTool")` 对 `toolArgs` 中的 `{{expr}}` 求值并将结果写回本地 `state`，驱动 `computed`/`visibleWhen` 实时重算）。
- **显式任务计划节点关联与内置 `ChatPlanCard`**：`AcpPlanEntry` 扩展 `id` / `dependsOn` / `toolCallIds` / `presentResultIds` / `approvalRequestId` / `detail`，新增 `summarizePlanDetails`、`linkPlanEntriesToMessages` 与 `promotePlan` 时间线选项；新增内置语义化组件 `ChatPlanCard` 并设为 `role: 'plan'` 默认回退渲染。
- **文档全量同步**：更新根目录 `README.md`、`AGENTS.md`、`CHANGELOG.md` 及 `chat` / `chat-ui` / `chat-core` / `chat-session` 四个包 README 至 `0.2.x` 现行架构。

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
