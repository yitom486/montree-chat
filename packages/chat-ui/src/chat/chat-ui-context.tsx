import { createContext, useContext, type ComponentType, type JSX, type ReactNode } from 'react'
import type {
  ChatCardHostActionMeta,
  ChatCardToolCallRequest,
  ChatCardUiContextSnapshot,
  ChatMessage,
  ChatToolLocation,
  GenerativeSubmitPayload,
} from '@yitom/chat-core'
import type { PresentGenUi, PresentGenUiPatchEnvelope } from '@yitom/contracts'
import type { GenUiSourceProps, GenUiSourceDiagnostics } from '@yitom/genui-react'
import type { GenUiStreamResult } from '@yitom/genui-core'

/** 内联卡片策略。单卡传入的选项优先于消息列表和 Provider。 */
export interface InlineGenUiOptions extends Pick<GenUiSourceProps, 'autoRepair' | 'onTruncation' | 'onArrayTruncation'> {
  strictComputed?: boolean
  /** 已提交的最终诊断，包含补丁失败、截断和修复记录。 */
  onDiagnostics?: (snapshot: GenUiSourceDiagnostics & { threadId: string }) => void
  /** React 提交后的原始解析结果，尚未应用 Patch 和展示修复。 */
  onParseResult?: (result: GenUiStreamResult, meta: { cardId: string; threadId: string; closed: boolean }) => void
}

/** 聊天 Markdown 主题三态（`light | dark | sepia`）。 */
export type ChatMarkdownTheme = 'light' | 'dark' | 'sepia'

export type ChatMarkdownComponents = {
  [Key in keyof JSX.IntrinsicElements]?:
    | ComponentType<JSX.IntrinsicElements[Key] & { node?: unknown }>
    | keyof JSX.IntrinsicElements
} & {
  inlineCode?: ComponentType<JSX.IntrinsicElements['code'] & { node?: unknown }>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- 兼容任意自定义 Markdown 元素组件
  [key: string]: ComponentType<any> | keyof JSX.IntrinsicElements | undefined
}

export type ChatMarkdownDownloadControl = boolean | { filename: string }
export type ChatMarkdownCopyControl = boolean | { onCopy?: () => void; onError?: (error: Error) => void }
export type ChatMarkdownCsvSeparator = ',' | ';' | '\t' | 'auto'

export type ChatMarkdownControls =
  | boolean
  | {
      table?:
        | boolean
        | {
            copy?: boolean
            csvSeparator?: ChatMarkdownCsvSeparator
            download?: ChatMarkdownDownloadControl
            fullscreen?: boolean
          }
      code?:
        | boolean
        | {
            copy?: ChatMarkdownCopyControl
            download?: ChatMarkdownDownloadControl
          }
      mermaid?:
        | boolean
        | {
            download?: ChatMarkdownDownloadControl
            copy?: ChatMarkdownCopyControl
            fullscreen?: boolean
            panZoom?: boolean
          }
      image?:
        | boolean
        | {
            download?: boolean
          }
    }

export interface ChatMarkdownRenderProps {
  text: string
  streaming: boolean
  className?: string
  theme: ChatMarkdownTheme
}

export interface InlineGenUiRenderProps {
  cardId: string
  raw: string
  closed: boolean
  streaming: boolean
  patches?: PresentGenUiPatchEnvelope[]
  threadId?: string
  prompting?: boolean
  onSubmit?: (payload: GenerativeSubmitPayload) => void | Promise<void>
}

export interface ChatCardHostBridge {
  onOpenLink?: (url: string) => boolean | void | Promise<boolean | void>
  onHostAction?: (
    action: string,
    payload: Record<string, unknown> | undefined,
    meta: ChatCardHostActionMeta,
  ) => void | Promise<void>
  onCallTool?: (req: ChatCardToolCallRequest) => Promise<unknown> | unknown
  onUpdateModelContext?: (snapshot: ChatCardUiContextSnapshot) => void
  getInitialCardState?: (cardId: string) => Record<string, unknown> | undefined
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
  /**
   * 可选：覆盖助手正文内联 ` ```gen-ui ` 流式片段的默认 `InlineGenUiCard` 渲染器。
   */
  renderInlineGenUi?: (props: InlineGenUiRenderProps) => ReactNode
  genUiOptions?: InlineGenUiOptions
  /**
   * 声明式 UI 的宿主扩展组件目录（经 `ChatMessageList` / `ChatUiProvider` 自动透传给内联卡片）。
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- 兼容各扩展组件 props，不引入 ../gen-ui 静态耦合
  genUiCatalog?: Record<string, ComponentType<any>>
  /**
   * @deprecated 请优先使用统一 `cardHostBridge.onCallTool`。
   * 声明式 UI 内 `action: "callTool"` 按钮的统一工具调用回调。
   */
  onGenUiCallTool?: (req: {
    toolName: string
    args: Record<string, unknown>
    buttonId: string
    resultKey?: string
    state: Record<string, unknown>
    result: PresentGenUi
    threadId: string
  }) => Promise<unknown> | unknown
  /**
   * @deprecated 请优先使用统一 `cardHostBridge.onHostAction`。
   * 声明式 UI 的宿主动作回调（如跳页、打开文件、存卡等非提交动作）。
   */
  onGenUiAction?: (
    action: string,
    payload?: Record<string, unknown>,
    meta?: { cardId: string; title: string },
  ) => void
  /**
   * @deprecated 请优先使用统一 `cardHostBridge.onUpdateModelContext`。
   * 声明式 UI 交互状态变更通知（供宿主按 `cardId` 持久化恢复）。
   */
  onGenUiStateChange?: (
    cardId: string,
    state: Record<string, unknown>,
    resolvedState: Record<string, unknown>,
  ) => void
  /**
   * @deprecated 请优先使用统一 `cardHostBridge.getInitialCardState`。
   * 可选：按 `cardId` 恢复持久化的初始交互状态。
   */
  getGenUiInitialState?: (cardId: string) => Record<string, unknown> | undefined
  /**
   * 统一卡片宿主桥（同时服务 GenUiCard / ReactArtifactCard / McpAppCard）：
   * 一次注入外链打开、宿主本地动作、工具调用与轻状态模型上下文同步。
   */
  cardHostBridge?: ChatCardHostBridge
  /**
   * 点击工具调用或资源链接中的文件路径/行号定位时回调（用于跳转编辑器或打开文件）。
   */
  onOpenLocation?: (location: ChatToolLocation) => void
  /**
   * 渲染工具调用内嵌的实时 ACP 终端输出（`ToolCallContent` `{ type: "terminal", terminalId }`）。
   */
  renderEmbeddedTerminal?: (terminalId: string, message: ChatMessage) => ReactNode
  /**
   * 点击工具调用或计划中引用的子代理会话（`{ type: "session", sessionId }`）时回调。
   */
  onOpenSubagentSession?: (sessionId: string) => void
  /**
   * 多待审批队列翻页上下文（单请求时可省略，默认展示 1/1）。
   */
  permissionQueue?: {
    index: number
    total: number
    onPrev?: () => void
    onNext?: () => void
  }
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
