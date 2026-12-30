# montree-chat

通用 ACP 聊天 SDK：通用协议基础契约、零 React 聊天核心、聊天渲染 UI 与会话绑定。
Montree 桌面与阅读器专属逻辑（`reader-core`、`annotations`、桌面 IPC/文档契约、批注提议卡片）已迁回 `montree` 主仓，本仓专注可复用的通用聊天能力与 Generative UI / MCP Apps / OpenUI 渲染基础设施。

## 独立使用 GenUI

没有聊天界面的项目可直接用 [GenUI React](packages/genui-react/README.md) 的 `<GenUI source={jsonl} />`。只做协议解析、表达式计算、状态管理和 Patch 的项目可使用 [GenUI Core](packages/genui-core/README.md)。两个包均不依赖聊天 SDK。

聊天项目可继续使用 `@yitom/chat/gen-ui`、`@yitom/chat-ui/gen-ui` 和原有样式配置。聊天适配器负责线程信息、工具桥和模型追问。

## 包

| 包 | 说明 |
|---|---|
| `@yitom/genui-core` | 零运行时依赖的 GenUI 协议与解析器 |
| `@yitom/genui-react` | 独立渲染、组件目录、共享作用域与交互 |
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
bun run build:genui # 只构建 GenUI 两包
bun run test:genui  # 只运行 GenUI 两包的测试
bun run typecheck   # 全包类型检查（@yitom/* 经 tsconfig paths 指源码）
bun run lint:ext    # 原生 ESM 相对导入扩展名检查
bun run test        # vitest 全包（同上，见 vitest.config.ts）
bun run build       # 按依赖拓扑逐包 emit 到 dist
```

## 分组发版

GenUI 两包组内同步版本。聊天五包（`contracts`、`chat-core`、`chat-ui`、`chat-session`、`chat`）保持组内同步版本。两组可分别发版。使用 overrides 时只锁定对应组，避免给全部 `@yitom/*` 强制指定同一版本。

```bash
GITHUB_REF_NAME=pkg-v0.1.0-genui bun scripts/publish.ts --check
GITHUB_REF_NAME=pkg-v0.6.0 bun scripts/publish.ts --check
```

实际发布由 GitHub Actions 的 `publish.yml` 执行。首次按顺序发布 `pkg-v0.1.0-genui`、`pkg-v0.6.0`，等待前者在 npm 可用后再推后者。工作流校验版本和标签，在组内按依赖顺序发布，跳过已存在的版本。仓库需要配置 `NPM_TOKEN` 与对应的发布权限。
