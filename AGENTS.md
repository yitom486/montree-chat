# montree-chat — 协作与发版约定

独立的 GenUI SDK（`genui-core`、`genui-react`，两包锁步）与五包锁步发布的通用 ACP 聊天 SDK（`contracts`、`chat-core`、`chat-ui`、`chat-session`、`chat`）。对外只依赖 `react`/`react-dom` peer（`^19.2.0`；OpenUI 入口另需可选 peer `@openuidev/react-lang`），组件不读宿主 store、不碰 IPC/Electron。

> 注：原 `annotations` 与 `reader-core` 已于 `0.2.0` 迁回 `montree` 主仓，本仓仅保留通用聊天能力、GenUI、MCP Apps 与可选 OpenUI 渲染基础设施。

## 进行中规划（供 Agent 接手执行）

- **Generative UI v2 优化方案（SDK 侧 SSOT，Phases 1–3 已随 `0.4.0` 落地）**：[`docs/gen-ui-v2-plan.md`](./docs/gen-ui-v2-plan.md)  
  核心思路：坚守 2+1 正交体系（不新造第 3 套围栏、不盲目膨胀组件目录），将 GenUI 从“后台表单卡片”演进为“文章级编辑排版 + 零摩擦内联交互”——Phases 1–3（匿名容器 Bug 修复、去 `Stepper`/`Accordion`/`SvgVisual` 双边框、`Checklist` 内建进度、`Card` 眉标/标签/点击展开 `detail`、单源 `state` 速查与黄金范例、安全内联 `SvgVisual` 32→33、`ReactArtifact` `minimal`/`bare` 轻壳与 `ArtifactFrame` 64px 矮高度+首帧 `html[data-chrome]`）均已在 `0.4.0` 发布；宿主侧 Phase 4 见 `montree/docs/internal/gen-ui-v2-host-plan.md`。`Flow`/`ConceptGrid`/`DivergingBar` 保留为二期按需候选。共享状态由 GenUI 提供。
- **v1 历史基线**：[`docs/gen-ui-evolution-plan.md`](./docs/gen-ui-evolution-plan.md)（`0.3.0` 落地，当前发布版本 `0.4.3`）。

## 发版

发版只走 GitHub Actions，不要在本机 `npm publish`。

GenUI 不得依赖聊天包，可通过 `bun run build:genui` 和 `bun run test:genui` 单独验收。按组发版，GenUI 使用 `pkg-v<version>-genui` 标签，聊天使用 `pkg-v<version>` 标签。若引入新的 GenUI 版本，先发布 GenUI 并确认 npm 可用，再发布聊天包。

1. **改版本号**：GenUI 组只同步两包版本。聊天组的五个包同步改成同一版本（`contracts`、`chat-core`、`chat-ui`、`chat-session`、`chat`），同步更新 `packages/chat/package.json`、各内部依赖范围与 `CHANGELOG.md`。
2. **本地验绿**：
   ```bash
   bun install
   bun run typecheck                  # tsc --noEmit
   bun run lint:ext                   # 原生 ESM 相对导入后缀门禁
   bun run test -- --maxWorkers=2     # vitest run（长文性能用例可用 CHAT_PERF_BUDGET_MS=6000）
   bun run build                      # 全部包按拓扑序 tsc -b 构建
   bun scripts/publish.ts --check     # 核对组内版本一致与拓扑序
   ```
3. **提交并推 master**，然后打标签推标签触发发布：
   ```bash
   git tag pkg-v0.3.0
   git push origin master
   git push origin pkg-v0.3.0
   ```
4. **监视到绿**：
   ```bash
   gh run list --workflow publish --limit 3
   gh run watch <run-id>
   ```
   `publish.yml` 只监听 `pkg-v*` 标签，在 ubuntu 上依次执行 `bun install`、`typecheck`、`lint:ext`、`test`、`build`，再运行 `bun scripts/publish.ts`：校验组内版本一致与 tag 版本匹配后，按依赖拓扑序逐包比对 `npm view <name>@<version>`，已发布的跳过，因此**重跑标签幂等**，不会重复发同一版本。
5. **发完核对**：`npm view @yitom/chat@<version> version` 与 `npm view @yitom/chat-ui@<version> version` 逐个确认；消费方升级前不要改动应用侧代码。

失败时先看 `gh run view <run-id> --log-failed`。常见原因：`NPM_TOKEN` secret 过期、某包版本已存在但内容不同（需换版本号而不是覆盖）、五包版本不一致或与 `pkg-v*` 标签不匹配。

标签推上去却没有新工作流时（`gh run list --workflow publish` 里看不到该标签），说明这次 push 事件没被接收：删标签重推即可，`publish.ts` 幂等，已发的包会跳过。

```bash
git push origin :refs/tags/pkg-v0.2.6
git push origin pkg-v0.2.6
```

## 版本与兼容

- 两个组各自保持版本一致；`chat-ui` / `chat-session` / `chat` 的 peer 要求均为 `react`/`react-dom` `^19.2.0`；`chat-ui` 与 `chat` 另声明可选 peer `@openuidev/react-lang` `^1.2.1`。
- 新增公开 prop 属于 minor 变更，删除或改签名必须 major，并在包 README 的接口表同步。
- 组件不引入宿主依赖：业务副作用、认证、模型请求一律经回调回宿主。

## 消费方接入

- `@import "@yitom/chat-ui/styles.css";`（或 `@import "@yitom/chat/styles.css";`）一次即可拿到形态与动效（关键帧、九格加载器、正文排版、动效 token）。宿主**只负责配色**：提供 shadcn 语义变量（`--foreground`/`--muted-foreground`/`--border`/`--card`/`--muted`/`--primary`），不配也有兜底值，不会出现隐形文字。
- `packages/chat/README.md`：单包聚合入口与各环境子路径导入。
- `packages/chat-ui/README.md#从其他项目接入`：安装、Tailwind `@source`、必需的主题 token、`ChatMessageList` 受控用法、OpenUI 与业务槽位。
- `packages/chat-session/README.md`：线程 store、ACP ingest、异步回合与可选 `ChatPanel`。
- 形态与动效归包，配色归宿主。新增动画时关键帧进 `packages/chat-ui/src/styles.css`（`@layer components`，宿主的 utilities 优先），不要在宿主里复制。

## 0.3.0 变更摘要

- **0.3.0**：`chat-ui` 按六大领域拆分并开放 `./core`/`/markdown`/`/artifacts`/`/mcp-app` 子路径；落地 GenUI 宽容归一化、Catalog 驱动纯声明式描述、`applyGenUiPatch` 增量局部更新、正文内联流式 ` ```gen-ui `（`parseGenUiStream` / `InlineGenUiCard`）、`GenUiCard` 状态持久化与 `callTool` 闭环、`evaluateGenUiComputed` 乱序依赖求值、统一 `ChatCardHostBridge` 与会话级 `uiContextByCardId` 轻上下文同步、`ReactArtifact` 双向沙箱桥与标准化 `onBuildError`，以及内置语义化 `ChatPlanCard` 任务编排与 GenUI 工具校验失败友好提示。

## 0.2.0 – 0.2.6 变更摘要

- **0.2.6**：新增可选 `@yitom/chat-ui/open-ui` 与 `@yitom/chat/open-ui`（`ChatOpenUICard` / `createOpenUIAssistantBody`），基于可选 peer `@openuidev/react-lang`。
- **0.2.5**：`GenUiCard` 新增 `bare` 与 `zoomable` 控制；`ChatPendingPermission.requestId` 等审批字段兼容 `string | number`。
- **0.2.4**：支持已闭合 `montree-present` 围栏流式即嵌；`GenUiCard` 标题栏支持 `renderHeaderActions` 实时动作槽。
- **0.2.3**：`GEN_UI_BUILTIN_TYPES` 扩展至 25 种（新增 `Stepper`/`Accordion`/`FlipCard`/`Diagram`/`Switch`/`KeyValue`）；`planInlinePresent` 自动将未写围栏的展示卡归位主回答。
- **0.2.2**：全家族补充 `sideEffects` 树摇声明，新增 `@yitom/chat-ui/gen-ui` / `@yitom/chat/gen-ui` 轻入口，补齐 `ChatMarkdown`/`ChatComposer`/`ChatMessageList`/`ChatPanel` 宿主扩展槽。
- **0.2.1**：新增零 `eval` / 零 `new Function` 的端侧表达式求值引擎（`gen-ui-expr.ts`）与顶栏紧凑配额徽章 `ChatQuotaBadge`。
- **0.2.0**：剥离 `annotations`、`reader-core` 与 Montree 阅读器/桌面专属契约，收敛为 5 包通用聊天 SDK；新增声明式 `GenUiCard` 体系、SEP-1865 `McpAppCard` Host、流式稳定分块与按需 Markdown 插件子集。

## 0.1.22 变更

- 新增统一聚合出口包 `@yitom/chat`（`packages/chat`），通过 Subpath Exports 一站式聚合核心包与 styles.css。
- 根入口提供开箱即用的通用 Agent 聊天组件与核心数据契约，彻底消除消费方在 package.json 中配置多包 overrides 的心智负担。
- 全家族版本号统一锁步升至 `0.1.22`。

## 0.1.20 变更

- 新增外链拦截：`ChatMarkdown` 与 `ChatMessageList` 接受 `onLinkClick(href)`，返回非 `false` 即由宿主接管并 `preventDefault`。桌面宿主（Tauri/Electron）必须接，否则 webview 会就地导航。
- 新增 `ChatUiProvider` / `useChatUiContext`：列表把宿主能力经 context 下传，气泡与工具卡里的 Markdown 一并生效，宿主只需在列表上传一次。
- 测试 3 条（接管/放行/缺省）。

## 0.1.19 变更

- 新增 `ChatSettingsMenu`：会话参数弹层，`settings` 为「分组 + 当前值 + 选项 + onChange」数组，组件不认审批/思考等业务概念。
- 选项改为单选行（`role="radiogroup"` / `aria-checked`），避免弹层里再套 Select 的焦点与层级问题；选择后不关闭弹层。
- 测试 5 条（渲染、选中态、回调、禁用、hint、非默认提示点）；README 开箱组件表补一行。

## 0.1.18 变更

- 新增 `ChatEmptyState`：空态卡片（图标 / 标题 / 说明 / 提示 / 操作），替代各宿主自写的引导区。
- 新增 `ChatHistoryMenu`：会话历史弹层，条目只要 `{ id, title, subtitle?, timestamp? }`；新建、压缩、分叉、归档全部按回调存在与否渲染，也可当只读列表用；`footer` 放宿主开关。
- README 增加「开箱组件」整节：五个组件的 props 表、语义说明和一份直接可用的面板组合示例。
- 测试：新增 8 条（空态 2、历史弹层 6，含 Base UI 浮层的 happy-dom 兜底写法）。

## 0.1.17 变更

- 新增 `ChatComposer`：自增高 textarea、IME 三重守卫、Enter 发送 / Shift+Enter 换行、发送与停止按钮；`running` 只切换按钮与文案，不阻止「生成中追加引导」；模型选择、会话参数、排队动作经 `toolbarStart` / `renderActions` 槽位接入。带 6 条行为测试。
- 新增 `ChatStatusBadge`：连接/就绪/进行中/回退/失败统一成四档 tone + 呼吸点，宿主不再各写一套颜色分支。
- 新增 `ChatPanelHeader`：标题 + 状态行 + 右侧操作的三段式骨架。
- 目的：宿主只保留业务（谁连接、发什么、怎么排队），形态与键盘语义留在包内。

## 0.1.16 变更

- 新增 `@yitom/chat-ui/styles.css`（`exports["./styles.css"]`）：`fade-slide-in`、`beui-message-in`、`bui-fade-up`、`bui-shimmer-text`、`agent-pixel-pulse` 关键帧、九格像素加载器规则、`.markdown-preview.agent-md` 正文排版、`--chat-motion-*` 节奏 token。此前这些全靠宿主各自复制，漏一个就是「动画不动 / 标签隐形」。
- `BeuiThinkingShimmer`：渐变变量加 `currentColor` 兜底；动效从内联 animation 移到 `.chat-shimmer-text`，节奏可由宿主 token 覆盖。
- `scripts/build.ts` 构建时把 `styles.css` 拷进 `dist`（tsc 不处理 CSS）。


## 0.1.15 变更

- `ChatMessageList` 新增 `renderMessageFooter(message)`：逐条气泡下方追加宿主内容（朗读、来源标签）。`message.id` 即宿主原始消息 id；返回空值该条不占位；**不传时 DOM 与 0.1.14 逐字一致**。
- `agent-md` 正文字号 `12px → 14px`。
- `chat-core`：思考阶段开始时不再把「空回复占位」当成正文边界，修复流式正文被截断到占位消息的问题。
- `chat-session`：导出 `ingest/acp-update-intent`（纯适配层，不改宿主时序）。
