# @yitom/chat-ui

聊天渲染 UI 层：**无头 hooks + 默认样式组件**。不 import ACP 传输/session，不读宿主 store；所有交互经回调回宿主，再由宿主进 ACP。

## 从其他项目接入

### 选择接入层

| 需求 | 使用方式 |
|---|---|
| 只要聊天壳与无头 hooks（零重交互卡依赖） | 从 `@yitom/chat-ui/core` 按需导入列表、输入框、气泡与 headless hooks |
| 只渲染 Markdown | `@yitom/chat-ui/markdown` 的 `ChatMarkdown`；轻入口用 `@yitom/chat-ui/lazy` 的 `ChatMarkdownLazy` |
| 只使用声明式 GenUI 卡片 | 从 `@yitom/chat-ui/gen-ui` 按需导入 `GenUiCard` / `DEFAULT_GEN_UI_CATALOG`（不拉入 Streamdown / Mermaid） |
| 只使用隔离 Artifact / 图解卡 | 从 `@yitom/chat-ui/artifacts` 按需导入 `ArtifactFrame` / `HtmlArtifactCard` / `ReactArtifactCard` / `DiagramViewerCard` |
| 只使用 SEP-1865 MCP App 卡 | 从 `@yitom/chat-ui/mcp-app` 按需导入 `McpAppCard` / `McpAppCardLazy` / `buildMcpAppDocument` |
| 渲染 OpenUI Lang 回复 | 可选入口 `@yitom/chat-ui/open-ui`（`ChatOpenUICard` / `createOpenUIAssistantBody`），接收宿主提供的 OpenUI 组件库 |
| 直接要一个能用的输入框 | `ChatComposer`：自增高 textarea、IME 防误触、`/` 命令补全、Enter 发送、中途引导、发送/停止 |
| 自备消息、输入框和请求链路 | `ChatMessageList`：受控消息列表，包含历史分页、滚动恢复、工作记录、气泡与审批展示 |
| 自定义列表布局 | 单独组合 `ChatMessageBubble`、`ChatActivityGroup`，或用 `useChatTimeline` 自绘 |
| 同时需要线程 store、发送/取消及 ACP 映射 | 再接 `@yitom/chat-session`，见 [会话包说明](../chat-session/README.md) |

UI 包不依赖 Montree 的 Zustand store、IPC、Electron 或认证实现，也不主动调用模型。消息结构使用 `@yitom/chat-core` 的 `ChatMessage`；领域专属展示与工具卡片通过扩展槽位与回调接入。

`chat-session` 的 `ChatPanel` 是另一种包含输入框的最小现成组合；它不等于本节的 `ChatMessageList`，不要据此假定两者具有相同的历史窗口/滚动恢复接口。

### 安装与版本

以下示例对应当前 `0.2.6` 版本（外部项目推荐直接安装聚合包 `@yitom/chat`，避免手动维护多包版本对齐）：

```bash
bun add @yitom/chat-ui@0.2.6 @yitom/chat-core@0.2.6 react@^19.2.0 react-dom@^19.2.0
# 如启用 @yitom/chat-ui/open-ui，另安装可选 peer：
bun add @openuidev/react-lang@^1.2.1 zod@^4.0.0
```

默认组件使用 Tailwind 4。项目尚未配置时，按项目构建工具接入 Tailwind，再安装动画样式依赖：

```bash
bun add -d tailwindcss tw-animate-css
```

如果同时消费 `contracts`、`chat-core`、`chat-ui`、`chat-session`、`chat`，将实际消费的家族包统一到同一版本（或直接安装 `@yitom/chat` 单包）。只用 UI 不必手动安装全部子包，运行时依赖由包管理器处理。

### 样式与容器

引入一次包的皮肤与动效（关键帧、九格加载器、正文排版都在里面）：

```css
@import "tailwindcss";
@import "tw-animate-css";
@import "streamdown/styles.css";
@import "katex/dist/katex.min.css";
@import "@yitom/chat-ui/styles.css";
@source "../node_modules/@yitom/chat-ui/dist";
```

`@source` 路径相对于该 CSS 文件，monorepo/hoist 布局需调整到实际安装目录。没有扫描包的 dist，会丢失工具卡、状态和按钮等 Tailwind 类。

`styles.css` 只是**形态与动效**，颜色仍然来自宿主主题：它消费 shadcn 语义变量（`--foreground`、`--muted-foreground`、`--border`、`--card`、`--muted`、`--primary`）并带兜底值，宿主没配主题时也不会出现隐形文字。规则包在 `@layer components`，宿主的 Tailwind utilities 永远优先，需要改样式直接加类名或在后面覆盖。动效节奏由 `--chat-motion-enter`、`--chat-motion-shimmer`、`--chat-motion-pixel` 控制。

默认组件还需要消费方提供 shadcn 风格的语义主题（例如 `background`、`foreground`、`card`、`popover`、`primary`、`secondary`、`muted`、`accent`、`border`、`input`、`ring` 及相应前景色）。包自带形态与动效（`styles.css`），但**不替宿主决定配色**，`theme="dark"` 也不会替宿主切换这些 CSS 变量。已有 shadcn/Tailwind 主题可以直接复用。正文排版（`.markdown-preview`/`.agent-md`）已随 `styles.css` 提供默认值，宿主需要不同字体或密度时再覆盖即可。

列表外层必须有确定高度，并允许 flex 子项收缩，例如下例中的 `h-[480px] min-h-0`，否则不会形成内部滚动区域。列表自己创建 assistant-ui runtime/provider，无需再为它创建另一套消息镜像。

### 最小受控消息列表

```tsx
import { useState } from 'react'
import { ChatMessageList, type ChatScrollSnapshot } from '@yitom/chat-ui'
import type { ChatMessage } from '@yitom/chat-core'

const initialMessages: ChatMessage[] = [
  { id: 'u1', role: 'user', text: '你好', createdAt: 1 },
  { id: 'a1', role: 'agent', text: '你好，有什么可以帮你？', createdAt: 2 },
]

export function ExampleChat() {
  const threadId = 'example-thread'
  const [messages] = useState(initialMessages)
  const [scrollByThread, setScrollByThread] = useState<Record<string, ChatScrollSnapshot>>({})

  return (
    <div className="flex h-[480px] min-h-0 flex-col">
      <ChatMessageList
        key={threadId}
        threadId={threadId}
        messages={messages}
        theme="light"
        prompting={false}
        pendingPermission={null}
        initialScroll={scrollByThread[threadId]}
        onScrollSnapshot={(id, snapshot) => {
          setScrollByThread(previous => ({ ...previous, [id]: snapshot }))
        }}
        emptyState={<p>开始新对话</p>}
      />
    </div>
  )
}
```

本例只展示 UI，不包含发送或模型连接。实际项目把自己的消息源、运行态和输入框接进来；追加正文和工具状态时以新数组/对象更新 props，不原地修改消息。流式消息使用 `streaming: true`，完成后清除；`prompting` 表示整个回合是否仍进行中。

切换线程时必须改变列表的 React `key`，按线程重建内部窗口与恢复状态；`initialScroll` 仅用于该次挂载初始化。快照回调的 `id` 是产生快照的线程，宿主按这个 id 保存，不能临时读取当前活动线程。示例只保存到内存；跨重载恢复需接宿主存储，跨窗口也由宿主自行划分作用域。高频快照在大型应用中可写入无订阅者的存储或由宿主合并保存，避免重绘整个页面。

### 开箱组件

除了消息列表，下面这些组件可以直接用，宿主只接业务回调：

| 组件 | 用途 | 关键 props |
|---|---|---|
| `ChatMessageList` | 消息区：历史窗口、贴底跟滚、工作记录、审批、回到底部 | `messages` / `threadId` / `prompting` / `renderAssistantBody` / `getCopyText` / `renderMarkdown` / `renderMessageFooter` / `renderToolOverride` / `emptyState` / `onLinkClick` |
| `ChatComposer` | 输入区：自增高、IME 防误触、`/` 命令补全、Enter 发送、中途引导、发送/停止 | `ref` / `value` / `onValueChange` / `onSubmit` / `onSteer` / `commands` / `onModifierEnter` / `enterBehaviorWhileRunning` / `running` / `onStop` / `hasAttachments` / `headerSlot` / `attachmentsSlot` / `onPasteFiles` / `toolbarStart` / `renderActions` |
| `ChatPanelHeader` | 顶栏骨架：标题 + 状态行 + 右侧操作 | `title` / `status` / `subtitle` / `actions` |
| `ChatStatusBadge` | 状态胶囊：连接/就绪/进行中/回退/失败 | `tone` / `label` / `pulse` / `icon` / `title` |
| `ChatQuotaBadge` | 顶栏紧凑配额徽章：悬停/聚焦展开窗口进度与重置倒计时 | `quota` / `refreshing` / `onRefresh` |
| `ChatEmptyState` | 空态卡片：图标 + 标题 + 说明 + 提示 + 操作 | `title` / `description` / `hint` / `action` / `icon` |
| `ChatHistoryMenu` | 会话历史弹层：列表 + 新建 + 压缩/分叉/归档 | `entries` / `onSelect` / `onCreate` / `onCompact` / `onFork` / `onArchive` / `footer` |
| `ChatSettingsMenu` | 会话参数弹层：分组单选（审批、思考深度等） | `settings`（`{ id, label, value, options, onChange }[]`）/ `nonDefault` / `open` |
| `InlineGenUiCard` | 流式交互卡片，继承列表或 Provider 的 genUiOptions | `strictComputed` / `autoRepair` / `onTruncation` / `onArrayTruncation` / `onParseResult` / `onDiagnostics` |
| `GenUiCard` | 声明式 GenUI 交互卡（33 种内置组件含安全 `SvgVisual` + 14 种零依赖 SVG 图表 + 端侧表达式联动 + `callTool` 工具回写 + 状态持久化） | `result` / `initialState` / `onStateChange` / `onCallTool` / `catalog` / `onSubmit` / `onAction` / `renderHeaderActions` / `onOpenInPane` / `renderMermaid` / `bare` / `zoomable` |
| `ReactArtifactCard` | 隔离 React 产物卡（支持 `card` / `minimal` / `bare` 三档外壳、`initialHeight` 紧凑自适应高度与双向沙箱桥接） | `result` / `chrome` / `colorScheme` / `onCompile` / `onExport` / `onBuildError` / `onSubmit` / `onHostAction` / `onCallTool` / `onUpdateModelContext` / `onOpenLink` |
| `ChatPlanCard` | 内置任务计划卡（步骤进度、前置依赖、挂起审批、关联工具/产物、单步重试/执行/跳过） | `entries` / `title` / `messages` / `compact` / `defaultOpen` / `onStepAction` / `onSelectTool` / `onSelectArtifact` |
| `McpAppCard` | SEP-1865 MCP Apps 隔离宿主卡（JSON-RPC 2.0 桥接 + CSP） | `result` / `colorScheme` / `onReadResource` / `onCallTool` / `onOpenLink` / `onSubmit` / `onUpdateModelContext` |
| `ChatOpenUICard` | 可选 OpenUI Lang 渲染卡（子路径 `@yitom/chat-ui/open-ui`） | `library` / `program` / `streaming` / `fallback` / `initialState` / `onStateUpdate` / `onAction` / `toolProvider` |

**`ChatComposer`**：`running` 只切换停止按钮与占位文案，**不阻止发送**（生成中默认按 `enterBehaviorWhileRunning="steer"` 走 `onSteer`，或切 `'submit'` 走 `onSubmit`）；需要硬拦截时传 `disabled`。`onSubmit` 返回 `false` 会保留草稿。`toolbarStart` 放模型/参数选择器，`renderActions` 放额外动作（如「加入下一轮队列」），发送与停止按钮由组件自己渲染。

**`ChatStatusBadge`**：四个 tone 分别是 `neutral`（未连接/进行中）、`positive`（已连接/就绪）、`warning`（回退/降级）、`danger`（失败）。`pulse` 给呼吸点，`icon` 可替换圆点。语义由宿主判断，组件只管呈现。

**`ChatHistoryMenu`**：`entries` 只需 `{ id, title, subtitle?, timestamp? }`；没传的回调对应的行内按钮不会渲染，因此也能当只读历史用。`onRefresh` 在打开弹层时触发。`footer` 放「保留新会话」这类开关。

**`ChatSettingsMenu`**：每个分组是「当前值 + 选项数组 + onChange」，组件不认任何业务概念（审批策略、思考档都由宿主定义）。选项用单选行而不是嵌套下拉——弹层已是一层浮层，再套 Select 会有焦点与层级问题；2–5 个短选项点一下即可。选择后弹层不关闭，方便连续改多项。

**`GenUiCard`**：内置 33 类组件目录（`DEFAULT_GEN_UI_CATALOG`，含安全白名单 `SvgVisual` 内联矢量图）、14 种零依赖 SVG 图表及零 `eval` / 零 `new Function` 表达式求值引擎（`@yitom/genui-core/expression`），支持客户端 0ms 衍生指标、条件显隐、KaTeX 公式、安全矢量图与零依赖 SVG 图表联动；支持 `initialState` / `onStateChange` 外部状态持久化，以及通过 `onCallTool` 响应 `Button(action: "callTool")` 将工具返回值直接写回本地 `state`；可通过 `bare` / `zoomable` 控制嵌入形态与放大门户。现有聊天项目继续从 `@yitom/chat-ui/gen-ui` 导入。无聊天上下文的项目可直接使用 `@yitom/genui-react`。

**外链与 Markdown 扩展**：`ChatMessageList` 与 `ChatMarkdown` 都接受 `onLinkClick(href)`。返回 `true`（或任意非 `false`）表示宿主已处理，组件会 `preventDefault`；返回 `false` 保留默认行为。桌面宿主（Tauri / Electron）必须接管，否则点链接会在 webview 里就地导航。列表内部经 `ChatUiProvider` 下传 `onLinkClick`、`urlTransform`、`transformMarkdownChildren`、`markdownComponents`、`markdownControls`、`renderMarkdown` 与 `renderMermaid`，气泡与卡片里的 Markdown 一并生效。

### OpenUI Lang（可选）

启用 OpenUI 的宿主安装 `@openuidev/react-lang` 和 `zod`，用 `createLibrary()` 注册自己的组件与动作。通过 `renderAssistantBody` 挂入聊天消息列表。

```tsx
import { ChatMessageList } from '@yitom/chat-ui'
import { createOpenUIAssistantBody } from '@yitom/chat-ui/open-ui'
import { library } from './openui-library.js'

const renderAssistantBody = createOpenUIAssistantBody({
  library,
  onAction: (event, message) => handleAction(event, message.id),
})

<ChatMessageList messages={messages} threadId={threadId} renderAssistantBody={renderAssistantBody} />
```

由宿主把组件库生成的指令加到 Agent 提示词中。下面的配置启用卡片内状态联动，并对齐这个渲染入口识别的围栏格式。

```ts
const openUIInstructions = library.prompt({
  inlineMode: true,
  bindings: true,
  toolCalls: false,
  additionalRules: [
    '需要交互卡片时，整条回复只输出一个标记为 openui-lang 的代码围栏。',
    '每张卡片都输出含 root 的完整程序，重复生成时也提供完整程序。',
    '普通回复继续使用 Markdown。',
  ],
})
```

渲染入口也识别 `openui` 围栏。流式回复可在围栏闭合前显示组件，回答完成后才启用交互。普通回复和包含其它正文的 Markdown 交给现有正文渲染器。

已经持有 OpenUI Lang 的宿主可直接使用 `ChatOpenUICard`，并通过 `initialState` 与 `onStateUpdate` 自行保存表单状态。卡片内的 `@Set` 可更新本地界面，追问和自定义动作交给宿主处理。`ChatOpenUICard` 和 `createOpenUIAssistantBody` 可选传入 `toolProvider`。流式期间禁用，完成后由宿主显式授权的工具处理查询与操作。Query 在挂载时可能自动执行（含历史回放），请仅开放可安全重放的查询，写操作必须由宿主鉴权和确认。

组合起来就是一个完整面板：

```tsx
import {
  ChatPanelHeader, ChatStatusBadge, ChatMessageList, ChatComposer, ChatEmptyState,
} from '@yitom/chat-ui'

export function ChatPanelShell({ connected, messages, threadId, draft, setDraft, send, busy, stop }) {
  return (
    <div className="flex h-full min-h-0 flex-col rounded-xl border border-border/60 bg-card">
      <ChatPanelHeader
        title="助手"
        status={<ChatStatusBadge tone={connected ? 'positive' : 'neutral'} label={connected ? '已连接' : '未连接'} />}
        subtitle="模型与轨道信息由宿主决定"
      />
      <ChatMessageList
        threadId={threadId}
        messages={messages}
        prompting={busy}
        emptyState={<ChatEmptyState title="开始新对话" description="描述你的问题，或直接提问。" />}
      />
      <ChatComposer
        className="p-3 pt-1.5"
        value={draft}
        onValueChange={setDraft}
        onSubmit={(text) => { void send(text); return true }}
        running={busy}
        onStop={stop}
      />
    </div>
  )
}
```

### 业务槽位与扩展回调

| 接口 | 消费方职责 |
|---|---|
| `pendingPermission` + `onPermissionRespond(optionId)` | 展示待审批数据；响应回传自己的权限服务，完成后更新待审批状态。仅传数据不会自动批准工具 |
| `renderAssistantBody(message, ctx)` | 覆盖助手正文渲染（如结构化块、OpenUI 卡片、自定义错误卡）；返回 `null` / `undefined` 时回退默认 `ChatMarkdown` |
| `getCopyText(message)` | 定制「复制回答原文」文本，返回 `null` 隐藏复制按钮 |
| `renderBusinessResult(message, options)` | 渲染产品自己的工具结果，或组合包内图表/HTML/React/GenUI/MCP App 卡片 |
| `renderPlanCard(message)` | 覆盖计划卡渲染；不传时默认渲染内置 `ChatPlanCard`（`planEntries` 非空时） |
| `promotePlan` | 将非空 `role: 'plan'` 提升为主时间线独立任务卡（默认 `false` 归入工作记录） |
| `onPlanStepAction` / `onPlanSelectTool` / `onPlanSelectArtifact` | 计划单步干预（`retry`/`skip`/`run`）及点击跳转关联工具调用与产物卡 |
| `renderToolOverride(message, { approvalSlot })` | 替换特定 tool 消息的整张卡片渲染（返回非 `null` 生效） |
| `renderToolFailureGuide(message)` | 工具失败时在折叠容器外注入恢复或引导动作 |
| `renderMessageExtras(message)` | 在气泡尾部追加领域扩展块 |
| `isPromotedMessage(msg, allMessages)` | 将特定工具/过程消息提升为主时间线单条展示 |
| `onGenerativeSubmit` | 将卡片交互提交载荷交给宿主，校验线程/会话后决定发送或后续处理 |
| `onEditMessage` | 将用户原文回填自己的输入框，后续发送由宿主决定 |
| `renderMessageFooter(message)` | 在每条气泡下方追加宿主内容（朗读按钮、来源标签）；返回空值不占位 |
| `ref: ChatMessageListHandle` | `scrollToBottom()` 回到底部并恢复跟随 |
| `contentRef` / `bottomRef` / 根 DOM props | 获取正文容器/底部哨兵；接入选区、右键和自己的样式或事件 |

需要替换整个工作记录组时可用 `renderWorkLog`，不传则复用默认 `ChatActivityGroup`。公开接口与完整字段以包导出的 `ChatMessageListProps`、`ChatMessage` 和各卡片 Props 为准，不依赖私有 `dist/ui/*` 路径。

## 模块总览（6 大功能域）

包内源码按职能划分为以下目录（根入口 `.` 保持全量兼容重导出）：

### 1. 无头逻辑（`headless/`）

- `headless/use-chat-timeline.ts`：`useChatTimeline`，按真实 user 边界切回合，合并普通过程为 `work-log`，提升待审批/失败/富结果或命中 `isPromotedMessage` 的消息为独立条目。
- `headless/chat-history-window.ts`：`sliceChatWindow`、`CHAT_HISTORY_INITIAL_COUNT` / `CHAT_HISTORY_PAGE_STEP`、`resolveScrollViewport`、`ChatScrollSnapshot`。
- `headless/use-tool-display.ts`：`useToolDisplay`，将单条 tool 消息映射为 `ToolDisplayModel`（7 终态 × resultKind）。
- `headless/use-chat-composer-controller.ts`：`useChatComposerController`，受控草稿、发送/停止守卫、纯附件可发送判定与聚焦到末尾；键盘与 IME 归属保留在视觉 `textarea`。

### 2. 核心聊天壳与基础原语（`chat/` & `primitives/`，对应 `@yitom/chat-ui/core`）

- `chat/chat-message-list.tsx`：`ChatMessageList` + `ChatMessageListHandle`，基于 `@assistant-ui/react` external store runtime，内置历史窗口分页、滚动快照恢复、贴底跟随、运行状态行与孤立审批兜底。
- `chat/chat-composer.tsx`：`ChatComposer` + `ChatComposerHandle`，三重 IME 防误触、`/` 命令面板、`onSteer`、`onModifierEnter`、粘贴文件拦截与多插槽扩展。
- `chat/agent-message-bubble.tsx` / `chat/chat-activity-group.tsx` / `chat/agent-tool-call-card.tsx` / `chat/agent-result-entry.tsx`：消息分发、工作记录分组折叠与工具卡片。
- `chat/agent-permission-card.tsx` / `chat/tool-approval-slot.tsx`：审批卡与外置审批槽。
- `chat/chat-panel-header.tsx` / `chat/chat-status-badge.tsx` / `chat/chat-quota-badge.tsx` / `chat/chat-empty-state.tsx` / `chat/chat-history-menu.tsx` / `chat/chat-settings-menu.tsx`：面板顶栏、状态、配额、空态与弹层组件（基础弹窗原语来自 `@base-ui-components/react`）。
- `chat/chat-ui-context.tsx`：`ChatUiProvider` / `useChatUiContext`，统一下传外链拦截、URL 转换、Markdown 插件/组件扩展与 `renderMermaid`（不直接耦合 `streamdown` 类型）。
- `primitives/*`：通用底层外壳与原语（`button`、`dialog`、`tool-shell`、`message-shell`、`result-card`、`Bui*`、`Beui*`、`AgentChatItem`、`AgentLoadingState`、`cn`、`dev-log`、`layout-probe`）。

### 3. Markdown 富文本（`markdown/`，对应 `@yitom/chat-ui/markdown` & `./lazy`）

- `markdown/chat-markdown.tsx` / `markdown/chat-markdown.lazy.tsx`：`ChatMarkdown` / `ChatMarkdownLazy`、`resolveMermaidTheme`，基于 Streamdown + `md-blocks.ts` 稳定脚注分块 + `md-normalize.ts` 增量前缀规范化缓存 + 按需插件位掩码子集 + `rehype-raw` / `rehype-sanitize`消毒。

### 4. 声明式 GenUI（`gen-ui/`，对应 `@yitom/chat-ui/gen-ui`）

- `gen-ui/gen-ui-card.tsx` / `gen-ui-card.lazy.tsx`：`GenUiCard`、`GenUiCardLazy`、`buildGenUiSubmitPayload`。
- `@yitom/genui-core` 提供协议、表达式、流式解析、共享状态与 Patch。
- `@yitom/genui-react` 维护 33 类内置组件、14 种 SVG 图表及 React 渲染。可独立使用 `GenUI` 接收 JSONL 或 `GenUiCard` 接收已解析的数据。
- 本包对接聊天上下文、线程、模型追问与宿主工具。原有子路径、回调格式与 Tailwind 扫描目录保持兼容。

#### 扩展组件（GenUI 0.1.2 起）

宿主直接依赖版本匹配的 `@yitom/genui-core` 和 `@yitom/genui-react`。下例把声明放在组件外，服务端可复用同一份 `library.inlinePrompt`。完整的数字表达式会保留数值类型。

```tsx
import { createGenUiLibrary } from '@yitom/genui-core'
import { createGenUiCatalog } from '@yitom/genui-react'
import { InlineGenUiCard } from '@yitom/chat-ui/gen-ui'

const library = createGenUiLibrary({
  Duration: { description: '播放时长', props: { minutes: { type: 'number' } } },
})
const catalog = createGenUiCatalog(library, {
  Duration: ({ props }) => <strong>{props.minutes.toFixed(1)} 分钟</strong>,
})

export function Example() {
  const raw = [
    '{"state":{"episodes":3},"computed":{"total":"episodes * 24"}}',
    '{"type":"Duration","props":{"minutes":"{{total}}"}}',
  ].join('\n')
  return <InlineGenUiCard cardId="duration" raw={raw} catalog={catalog} closed streaming={false} />
}
```

流式卡片在同一个 `cardId` 下接收累计的 `raw`，生成时设置 `streaming={true}` 和 `closed={false}`。结束后再校验子节点引用。对整个聊天视图注册扩展时，将目录传给 `ChatUiProvider` 的 `value.genUiCatalog`。需要独立解析诊断时使用 `@yitom/genui-react` 的 `GenUI` 或 `GenUiSource` 上的 `onParseResult`。

### 5. 隔离 Artifact 与图解（`artifacts/`，对应 `@yitom/chat-ui/artifacts`）

- `artifacts/sandbox-html.ts`：`ArtifactFrame` 与 `McpAppHost` 共用的隔离沙箱 HTML 组装底座（`<base>`/`<meta>` 剥离 + CSP 前置）。
- `artifacts/artifact-frame.tsx` / `artifacts/artifact-zoom-surface.tsx` / `artifacts/html-artifact-card.tsx` / `artifacts/react-artifact-card.tsx` / `artifacts/diagram-viewer-card.tsx`：隔离 iframe、主题同步桥、放大预览门户、HTML/React 产物卡与图解卡。

### 6. MCP Apps、OpenUI 与兼容旧卡（`mcp-app/`、`open-ui.tsx`、`legacy/`）

- `mcp-app/*`（对应 `@yitom/chat-ui/mcp-app`）：`McpAppCard`、`McpAppCardLazy`、`mcp-app-host.ts`，实现 SEP-1865 隔离沙箱文档构建与 JSON-RPC 2.0 桥接。
- `open-ui.tsx`（对应 `@yitom/chat-ui/open-ui`）：`ChatOpenUICard` 与 `createOpenUIAssistantBody`。
- `legacy/component-ui-card.tsx` / `.lazy.tsx`（`@deprecated`）：旧版白名单交互卡，保留兼容导出，建议新项目迁至 `GenUiCard` 或 `ChatOpenUICard`。

## 导出路径与样式约定

- 入口子路径：`.`、`./core`、`./markdown`、`./lazy`（`ChatMarkdownLazy`）、`./gen-ui`、`./artifacts`、`./mcp-app`、`./open-ui`、`./styles.css`。
- 原语：`primitives/button.tsx`、`primitives/dialog.tsx`、`primitives/tool-shell.tsx`、`chat/chat-history-menu.tsx`、`chat/chat-settings-menu.tsx` 基于 `@base-ui-components/react`（通过 `render` 属性组合，无直接 `@radix-ui/*` 依赖）。
- 样式：消费方在全局 CSS 中引入 `@yitom/chat-ui/styles.css`、`streamdown/styles.css`、`katex/dist/katex.min.css` 与 `tw-animate-css`，并通过 `@source` 扫描 `@yitom/chat-ui/dist`。库入口本身不带 CSS 副作用 import，Node/SSR 导入安全。
- 对等依赖：`react` / `react-dom` 为 `^19.2.0`；`@openuidev/react-lang` 为可选 peer（`^1.2.1`）。

### 内联卡片策略

在 `ChatUiProvider` 的 value 或 `ChatMessageList` 上设置 `genUiOptions`。单独使用 `InlineGenUiCard` 时，将各选项直接作为 props 传入。卡片、列表、Provider 按此顺序逐项取值，显式传入 `false` 可关闭继承的功能。

```tsx
import type { InlineGenUiOptions } from '@yitom/chat-ui/core'

const genUiOptions: InlineGenUiOptions = {
  strictComputed: true,
  autoRepair: true,
  onTruncation: 'reject',
  onDiagnostics({ threadId, cardId, rejected, patchErrors }) {
    if (rejected || patchErrors.length) console.warn(threadId, cardId, rejected, patchErrors.map(e => e.index))
  },
  onParseResult(result, { threadId, cardId, closed }) {
    if (closed && result.diagnostics.length) {
      console.warn(threadId, cardId, result.diagnostics.map(issue => issue.code))
    }
  },
}
```

默认保留兼容计算和截断警告。只要求数组完整时可用 `onArrayTruncation: 'reject'`。任一适用的拒绝策略都会阻止展示。解析回调报告 Patch 和修复前的原始结果，可能包含业务数据。`onDiagnostics` 额外报告最终截断、展示拒绝、补丁失败下标和修复记录，恢复正常后也会通知。自动修复只在流结束并应用 Patch 后执行。自行替换渲染器时，使用 `InlineGenUiCard` 可继续继承上述配置。
