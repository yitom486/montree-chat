# montree-chat

通用 ACP 聊天 SDK：通用协议基础契约、零 React 聊天核心、聊天渲染 UI 与会话绑定。
Montree 桌面与阅读器专属逻辑（`reader-core`、`annotations`、桌面 IPC/文档契约、批注提议卡片）已迁回 `montree` 主仓，本仓专注可复用的通用聊天能力与 Generative UI / MCP Apps / OpenUI 渲染基础设施。

## 包

| 包 | 说明 |
|---|---|
| `@yitom/chat` | **统一出口聚合包**：聚合四包、样式与子路径，推荐外部项目消费此单包 |
| `@yitom/contracts` | 通用基础契约：`Result`/`AppError`、ACP DTO、通用呈现/Artifact/GenUI/MCP App 协议 |
| `@yitom/chat-core` | 聊天纯逻辑：feed 归约（支持宿主扩展钩子）、时间线分组、工具展示映射（零 React） |
| `@yitom/chat-ui` | 聊天渲染 UI：Streamdown 正文、气泡、工作记录、审批卡、通用扩展槽、Artifact / GenUI / MCP App / OpenUI 卡 |
| `@yitom/chat-session` | 会话绑定：线程 store（含 `transformThreadMessages` 通用扩展）、ACP 事件 ingest、ChatPanel |

依赖闭包自洽：消费 `@yitom/chat` 或 `@yitom/chat-ui` 对外只需 `react`/`react-dom` peer（`^19.2.0`）；启用 `@yitom/chat-ui/open-ui`（或 `@yitom/chat/open-ui`）时再额外提供可选 peer `@openuidev/react-lang`。

## 在其他项目使用

- [统一入口说明](packages/chat/README.md)：单包安装、子路径导入（`/contracts`、`/chat-core`、`/chat-ui`、`/chat-session`、`/gen-ui`、`/open-ui`、`/styles.css`）。
- [UI 接入指南](packages/chat-ui/README.md#从其他项目接入)：安装、Tailwind/主题、受控列表示例、滚动恢复、OpenUI 与业务槽位。
- [会话接入说明](packages/chat-session/README.md)：线程状态、存储/传输端口、异步回合与可选 `ChatPanel`。
- 渲染组件不依赖 Montree 宿主/Electron；模型请求、认证和业务副作用由消费方接入。只渲染消息时可单独消费 `@yitom/chat-ui`（或 `@yitom/chat/chat-ui`）。

## 演进计划

- [Generative UI 演进与流式内联改造计划](docs/gen-ui-evolution-plan.md)：面向正文内联流式 `gen-ui`、宽容解析、增量 Patch、统一宿主桥与正交 `2+1` 展示分层的四阶段路线图。

## 开发

```bash
bun install
bun run typecheck   # 全包类型检查（@yitom/* 经 tsconfig paths 指源码）
bun run lint:ext    # 原生 ESM 相对导入扩展名检查
bun run test        # vitest 全包（同上，见 vitest.config.ts）
bun run build       # 按依赖拓扑逐包 emit 到 dist
```

## 发版

```bash
bun scripts/publish.ts --check   # 本地核对五包版本号锁步与拓扑序
git tag pkg-v0.3.0 && git push origin pkg-v0.3.0
```

`publish.yml` 在发布前执行 `typecheck`、`lint:ext`、`test` 与 `build`，随后由 `scripts/publish.ts` 校验五包版本一致及 tag 匹配，按依赖拓扑逐包 `npm publish --access public --provenance`（已存在版本自动跳过）。
首次发版前需在仓库 Secrets 配 `NPM_TOKEN`，`@yitom` scope 需开通。

## 发版纪律（锁步）

五个 SDK 包（`contracts`、`chat-core`、`chat-ui`、`chat-session`、`chat`）同版本号一起发（当前 `0.3.x` 对齐），禁止单独发某一个包。原因：跨包共享协议契约与运行时类型实例要求消费树里每个包只有一个副本；版本一旦错开，包管理器就会装出多份实例。外部项目直接消费 `@yitom/chat` 可省去手动维护多包 `overrides`；若仍分别直引子包，消费方需用 `overrides` 将 `@yitom/*` 钉到同一版本。
