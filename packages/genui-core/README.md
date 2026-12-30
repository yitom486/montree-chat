# @yitom/genui-core

独立的 TypeScript 协议与运行时，零运行时依赖。适用于 Node、浏览器和 Worker。只需要解析、校验或计算时，安装这一个包即可。

```ts
import { parseGenUiStream, toInlinePresentGenUi } from '@yitom/genui-core'

const source = [
  '{"state":{"episodes":3},"computed":{"minutes":"episodes*24"}}',
  '{"type":"Text","props":{"content":"时长 {{minutes}} 分钟"}}',
].join('\n')
const parsed = parseGenUiStream(source, { closed: true })
const card = toInlinePresentGenUi('watch-time', parsed)
```

- `source` 是去掉 Markdown 围栏的完整 JSONL 正文。流式更新时传入截至当前的累计字符串并设置 `closed: false`，结束后设为 `true`。未形成有效卡片时检查 `parsed.failed` 和 `card`。
- `normalizeGenUiSpec` 校验组件树，`evaluateGenUiComputed` 求衍生值，`resolveGenUiValue` 解析模板。表达式不执行任意 JavaScript。
- `parseGenUiPatchEnvelope` 解析更新。调用者按 `targetId` 定位卡片，`applyPresentGenUiPatch` 返回带 `ok` 标记的结果。
- `createGenUiScopeStore` 创建隔离的内存状态。每个文档或会话使用独立实例。业务授权、工具执行与存储由宿主管理。

React 组件在 `@yitom/genui-react`。聊天命令及工具提示词由 `@yitom/contracts` 适配。
