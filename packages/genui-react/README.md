# @yitom/genui-react

独立渲染 GenUI。需要 React 和 React DOM 19.2，无需聊天 SDK、ACP、Electron 或模型服务。

```bash
bun add @yitom/genui-react react react-dom
```

在 Tailwind CSS v4 入口引入扫描规则，并配置 shadcn 语义色（foreground、muted、card、border、primary 等）。使用公式时另行引入 KaTeX 样式。

```css
@import "tailwindcss";
@import "@yitom/genui-react/styles.css";
```

```tsx
import { GenUI } from '@yitom/genui-react'

const source = [
  '{"state":{"episodes":3},"computed":{"minutes":"episodes*24"}}',
  '{"type":"Text","props":{"content":"时长 {{minutes}} 分钟"}}',
  '{"type":"Button","props":{"label":"确认","action":"submit"}}',
].join('\n')

export function WatchTime() {
  return <GenUI cardId="watch-time" source={source}
    onSubmit={({ state }) => { console.log(state.episodes) }} />
}
```

| 入口 | 使用方式 |
|---|---|
| `GenUI` | `source` 接收去掉围栏的累计 JSONL。传 `streaming` 时仅预览完整行，结束后置为 false 恢复交互。使用稳定的 `cardId` 接收匹配的 `patches`。 |
| `GenUiCard` | 已经有解析后的 `PresentGenUi` 时直接传 `result`。可通过 `catalog` 扩展内置组件。 |
| `GenUiScopeProvider` | 包裹同一文档中的卡片。首行元数据指定相同的 `sharedScope` 即可共享同名字段。不同文档使用不同 Provider。 |
| `onStateChange` / `initialState` | 宿主持久化并恢复用户输入。 |
| `onCallTool` | 宿主校验 `toolName`、参数和调用权限后执行工具，返回 `{ statePatch }` 更新状态。默认不执行工具。 |
| `onSubmit` | 接收 `result`、`state`、`fieldLabels` 和可选的 `extraPayload`、`buttonLabel`，宿主决定后续动作。 |

原有聊天集成继续使用 `@yitom/chat-ui/gen-ui` 或 `@yitom/chat/gen-ui`，保留线程上下文与原提交载荷。单独解析协议可使用 `@yitom/genui-core`。
