import { createContext, useContext, type ComponentProps, type ReactNode } from 'react'
import type { Streamdown } from 'streamdown'
import type { ChatMarkdownTheme } from './chat-markdown.js'

export type ChatMarkdownComponents = Partial<NonNullable<ComponentProps<typeof Streamdown>['components']>>
export type ChatMarkdownControls = ComponentProps<typeof Streamdown>['controls']

export interface ChatMarkdownRenderProps {
  text: string
  streaming: boolean
  className?: string
  theme: ChatMarkdownTheme
}

export interface ChatUiContextValue {
  /**
   * 外链点击拦截。返回 `true` 表示宿主已处理（组件会 `preventDefault`）；
   * 返回 `false` 或 `undefined` 时保留浏览器默认行为。
   *
   * 桌面宿主（Tauri / Electron）必须接管：否则 webview 会就地导航。
   */
  onLinkClick?: (href: string) => boolean | void
  /**
   * 自定义 URL 策略（覆盖默认 `sanitizeAgentUrl`）：返回安全 URL 或空串禁用链接/图片。
   */
  urlTransform?: (url: string, key?: string) => string
  /**
   * 段落/列表项/表格单元格（`p`/`li`/`td`/`th`）内子节点转换，可用于时间戳跳播增强等。
   */
  transformMarkdownChildren?: (children: ReactNode) => ReactNode
  /**
   * 叠加或覆盖 Markdown 标签渲染组件（与内置组件浅合并）。
   */
  markdownComponents?: ChatMarkdownComponents
  /**
   * Streamdown 控件开关（`table` / `code` / `mermaid` / `image`）。
   */
  markdownControls?: ChatMarkdownControls
  /**
   * 替换消息列表内 Markdown 正文渲染器（按需选用轻量插件子集或自定义 Streamdown 配置）。
   */
  renderMarkdown?: (props: ChatMarkdownRenderProps) => ReactNode
  /**
   * 声明式 UI 的 Mermaid 图表渲染槽（宿主注入 `<MermaidBlock source={...} />`）。
   */
  renderMermaid?: (source: string) => ReactNode
}

const ChatUiContext = createContext<ChatUiContextValue>({})

/** 为子树提供聊天 UI 的宿主能力。 */
export function ChatUiProvider({ value, children }: { value: ChatUiContextValue; children: ReactNode }) {
  return <ChatUiContext.Provider value={value}>{children}</ChatUiContext.Provider>
}

/** 读取宿主能力；没有 Provider 时返回空对象，行为与未接入时一致。 */
export function useChatUiContext(): ChatUiContextValue {
  return useContext(ChatUiContext)
}
