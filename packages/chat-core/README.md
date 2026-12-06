# @yitom/chat-core

聊天渲染纯逻辑层：**零 react、零 store、零 ACP 传输**。任何 UI（本仓 `chat-ui`、外部 App 自研 UI）都直接复用这一层。

## 模块结构（0.2.6）

| 模块 | 说明 |
|---|---|
| `chat-feed.ts` | `ChatFeedState` / `ChatFeedEvent` / `applyChatEvent` / `finalizeFeedMessages` 纯状态机；支持 `ChatFeedCtx.enrichToolMessage` 与 `finalizeMessages` 宿主扩展钩子，以及 id 锚定 `rollback-turn` 与 `turnEnded` 守卫 |
| `chat-message.ts` | `ChatMessage` 显示模型、`ChatToolDiff`、`ChatToolLocation`、`isToolActiveStatus`、`formatDuration`、`buildSimpleDiffLines` 与内容提取/扁平化纯函数 |
| `chat-timeline.ts` | 回合分组：`ChatTimelineItem`（`message` \| `work-log`），支持 `isPromotedMessage` 宿主提升判定，只读输入 |
| `prune-agent-replies.ts` | 中间空/过渡回复裁剪纯函数 |
| `tool-display-model.ts` | `ToolDisplayModel`（7 终态 × resultKind），展示终态唯一真源 |
| `tool-call-metadata.ts` | 提取真实工具名与有界参数摘要，兼容 MCP 包装解包 |
| `tool-failure-message.ts` | 工具失败摘要纯文案 |
| `enrich-tool-message.ts` | tool 消息 enrich（通用 present 结果挂载 + 可选宿主扩展钩子） |
| `parse-present-result.ts` | `montree_present` / `extractPresentJsonEnvelope` 展示结果解析（含截断/包装头剥离容错） |
| `inline-present.ts` | `planInlinePresent` / `splitInlinePresent`，识别正文 `montree-present` 围栏（含流式已闭合围栏）并自动归位未写围栏的展示卡至主回答 |
| `message-parts.ts` | `MessagePart` 变体与 `splitMessage()` 零件级拆分 |
| `permission-ui.ts` | 审批命中判定纯函数（`toolMessageNeedsApproval` 等） |
| `generative-submit.ts` | 生成式交互提交 payload 组装与字节上限校验 |
| `plan.ts` | `AcpPlanEntry`（含 `id` / `dependsOn` / `toolCallIds` / `presentResultIds` / `approvalRequestId` / `detail`）、`parseAcpPlanEntries`、`summarizePlanProgress`、`summarizePlanDetails` 与 `linkPlanEntriesToMessages` |
| `attachments.ts` | `AcpMessageAttachment` 附件摘要类型 |
| `url-policy.ts` | `sanitizeAgentUrl` Markdown 链接与图片源白名单策略 |
| `markdown-plugins.ts` | `remarkAgentAlert`、`rehypeMarkSubSup`、`rehypeAgentAnchors` 与 `agentSanitizeSchema` 消毒表 |

呈现契约（`PresentResult` 联合、`GenUiSpec`、`PresentMcpApp` 等）直接依赖 `@yitom/contracts`。

工具展示使用真实 `name` 与有界输入摘要（标题、图形类型、路径等）；通用 MCP 包装先解开再展示，稀疏完成更新保留原摘要。思考正文仅来自实际 thought 事件，进入新工具或正文阶段时结束上一段思考的 streaming；usage 中的思考 token 数不冒充思考正文。

## 门禁

- 禁 `electron` / `node:` / `react`（零 UI 框架依赖，仅依赖 `@yitom/contracts`、`hast-util-sanitize`、`remark-github-blockquote-alert`）。
- 原生 ESM 相对导入须带 `.js` 扩展名（由根脚本 `bun run lint:ext` 校验）。

`applyChatEvent` 保留稀疏工具更新未提供的已有业务字段；显式提供不同内容时重新解析呈现结果，不能复用旧卡片。未知运行时事件类型返回原状态，不产生通知。已知事件字段遵守 `ChatFeedEvent` 契约，协议载荷校验由调用方负责；新增事件类型仍须补齐归约分支。
