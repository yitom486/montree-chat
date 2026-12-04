# montree-chat

通用 ACP 聊天 SDK：通用协议基础契约、零 React 聊天核心、聊天渲染 UI 与会话绑定。
Montree 桌面与阅读器专属逻辑（`reader-core`、`annotations`、桌面 IPC/文档契约、批注提议卡片）已迁回 `montree` 主仓，本仓专注可复用的通用聊天能力与 Generative UI / MCP Apps 渲染基础设施。

## 包

| 包 | 说明 |
|---|---|
| `@yitom/chat` | **统一出口聚合包**：聚合四包与样式，推荐外部项目消费此单包 |
| `@yitom/contracts` | 通用基础契约：`Result`/`AppError`、ACP DTO、通用呈现/Artifact 协议 |
| `@yitom/chat-core` | 聊天纯逻辑：feed 归约（支持宿主扩展钩子）、时间线分组、工具展示映射（零 React） |
| `@yitom/chat-ui` | 聊天渲染 UI：Streamdown 正文、气泡、工作记录、审批卡、通用扩展槽、Artifact / Generative UI 卡 |
| `@yitom/chat-session` | 会话绑定：线程 store（含 `transformThreadMessages` 通用扩展）、ACP 事件 ingest、ChatPanel |

依赖闭包自洽：消费 `@yitom/chat` 或 `@yitom/chat-ui` 对外只需 `react`/`react-dom` peer（`^19.2.0`）。

## 在其他项目使用

- [UI 接入指南](packages/chat-ui/README.md#从其他项目接入)：安装、Tailwind/主题、受控列表示例、滚动恢复和业务槽位。
- [会话接入说明](packages/chat-session/README.md)：线程状态、存储/传输端口、异步回合与可选 ChatPanel。
- 渲染组件不依赖 Montree 宿主/Electron；模型请求、认证和业务副作用由消费方接入。只渲染消息时可单独消费 chat-ui。

## 开发

```bash
bun install
bun run typecheck   # 全包类型检查（@yitom/* 经 tsconfig paths 指源码）
bun run test        # vitest 全包（同上，见 vitest.config.ts）
bun run build       # tsc project-references 逐包 emit 到 dist（拓扑序）
```

## 发版

```bash
git tag pkg-v0.1.0 && git push origin pkg-v0.1.0
```

`publish.yml` 构建后逐包 `npm publish --access public --provenance`，已存在版本自动跳过。
首次发版前需在仓库 Secrets 配 `NPM_TOKEN`，`@yitom` scope 需开通。

## 发版纪律（锁步）

六包同版本号一起发（`0.1.x` 对齐），禁止单独发某一个包。原因：branded nominal 类型
（如 `ChapterKey` 的 `unique symbol`）要求消费树里每个包只有一个副本；版本一旦错开，
包管理器就会装出 `0.1.0` 与 `0.1.1` 两份实例，类型直接互斥。消费方（主仓）用
`overrides` 把六包钉到同一版本，发版后记得同步改那边的 overrides。
