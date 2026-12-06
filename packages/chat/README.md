# @yitom/chat

通用 ACP 聊天 SDK 统一出口包（Umbrella Package）。

聚合 `@yitom/contracts`、`@yitom/chat-core`、`@yitom/chat-ui`、`@yitom/chat-session` 四个核心包，消除多包版本锁步与 `overrides` 维护负担。

## 安装

```bash
bun add @yitom/chat
```

对等依赖（按实际使用的子路径提供）：

```bash
bun add react@^19.2.0 react-dom@^19.2.0
# 可选：仅在使用 @yitom/chat/open-ui 时安装
bun add @openuidev/react-lang@^1.2.1 zod@^4.0.0
```

## 子路径导入（环境与按需解耦）

- `@yitom/chat`：开箱即用的通用 Agent 聊天组件（`ChatMessageList`、`ChatComposer`、`ChatPanel` 等）、核心状态模型与基础契约。
- `@yitom/chat/contracts`：通用基础契约（`Result` / `AppError`、ACP DTO、呈现/Artifact/GenUI/MCP App 协议；零 React，适用 Node / Electron 主进程）。
- `@yitom/chat/chat-core`：聊天状态机、时间线归约、工具展示映射（零 React 纯逻辑）。
- `@yitom/chat/chat-ui`：完整聊天渲染 UI 组件库与 headless hooks（React 19 + Tailwind 4）。
- `@yitom/chat/chat-ui/core`：轻量化聊天核心壳与 headless hooks（不含重交互卡、Artifact 与 Markdown 静态依赖）。
- `@yitom/chat/markdown`：聊天专用 Markdown 渲染器（`ChatMarkdown`、`ChatMarkdownLazy`、`parseMarkdownIntoStableBlocks`）。
- `@yitom/chat/gen-ui`：轻量声明式 GenUI 入口（仅导出 `GenUiCard` 与 `DEFAULT_GEN_UI_CATALOG`，不拉入 Streamdown / Mermaid）。
- `@yitom/chat/artifacts`：隔离 iframe 沙箱底座、HTML / React Artifact 与图解卡片。
- `@yitom/chat/mcp-app`：SEP-1865 MCP Apps 隔离宿主与 JSON-RPC 2.0 桥接卡片。
- `@yitom/chat/open-ui`：可选 OpenUI Lang 渲染入口（`ChatOpenUICard`、`createOpenUIAssistantBody`），需安装可选 peer `@openuidev/react-lang`。
- `@yitom/chat/styles.css`（别名 `@yitom/chat/chat-ui/styles.css`）：自带皮肤、关键帧动效与 Markdown 排版样式。
- `@yitom/chat/chat-session`：线程 store、ACP 事件归约、异步回合控制器与 `ChatPanel`。
