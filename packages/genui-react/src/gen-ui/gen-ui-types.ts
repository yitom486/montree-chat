import type { ComponentType, ReactNode } from 'react'
import type { GenUiChrome, GenUiState, PresentGenUi } from '@yitom/genui-core'
export { collectInitialGenUiState, type GenUiState } from '@yitom/genui-core'

export interface GenUiSubmission {
  result: PresentGenUi
  state: GenUiState
  fieldLabels: Map<string, string>
  extraPayload?: Record<string, unknown>
  buttonLabel?: string
}

export interface GenUiToolCallRequest {
  toolName: string
  args: Record<string, unknown>
  buttonId: string
  resultKey?: string
  state: GenUiState
  result: PresentGenUi
}

export interface GenUiToolCallResult {
  statePatch?: Record<string, unknown>
  value?: unknown
  message?: string
  error?: string
}

export interface GenUiRuntimeContext {
  result: PresentGenUi
  state: GenUiState
  resolvedState: GenUiState
  streaming?: boolean
  disabled: boolean
  prompting: boolean
  submitting: boolean
  submittingButtonId: string | null
  submittedButtonId: string | null
  hasToolCaller: boolean
  callingToolButtonId: string | null
  setField: (id: string, value: unknown) => void
  resetState: () => void
  patchState: (patch: Record<string, unknown>) => void
  submit: (payload?: Record<string, unknown>, buttonLabel?: string, buttonId?: string) => void
  callTool: (req: {
    toolName: string
    args?: Record<string, unknown>
    resultKey?: string
    buttonId: string
    buttonLabel?: string
  }) => Promise<{ ok: boolean; message?: string }>
  triggerAction?: (action: string, payload?: Record<string, unknown>) => void
  /** 可选：Mermaid 图解渲染槽（由宿主 `<MermaidBlock />`  提供） */
  renderMermaid?: (source: string) => ReactNode
}

export interface GenUiComponentProps {
  id: string
  props: Record<string, unknown>
  children?: ReactNode
  /** 仅容器组件（如 Tabs）按子元素数组索引渲染时使用 */
  childNodes?: ReactNode[]
  runtime: GenUiRuntimeContext
}

export type GenUiCatalog = Record<string, ComponentType<GenUiComponentProps>>

export interface GenUiCardProps {
  result: PresentGenUi
  streaming?: boolean
  prompting?: boolean
  /** 可选：恢复外部持久化的交互状态（与 `spec.state` 合并覆盖） */
  initialState?: GenUiState
  /** 可选：本地状态发生变化时回调宿主持久化（不在首次挂载时触发） */
  onStateChange?: (state: GenUiState, resolvedState: GenUiState) => void
  /** 宿主扩展组件目录（同名时覆盖默认组件，新增即扩展领域能力） */
  catalog?: GenUiCatalog
  /** Host components that already provide their own frame in minimal mode. */
  framedTypes?: ReadonlySet<string>
  onSubmit?: (payload: GenUiSubmission) => void | Promise<void>
  /** 可选：卡片内按钮 `action: "callTool"` 的结构化工具回调，返回 `statePatch` / `value` 或任意结果写回本地态 */
  onCallTool?: (
    req: GenUiToolCallRequest,
  ) => Promise<GenUiToolCallResult | unknown> | GenUiToolCallResult | unknown
  /** 自定义动作回调（非 submit/copy 的 Button.action） */
  onAction?: (action: string, payload?: Record<string, unknown>) => void
  /** 可选：宿主在卡片标题栏右侧注入实时状态感知动作按钮（如复制/插入文档/存卡） */
  renderHeaderActions?: (ctx: {
    result: PresentGenUi
    state: GenUiState
    resolvedState: GenUiState
  }) => ReactNode
  /** 可选：宿主「在副屏/独立工作区打开」回调 */
  onOpenInPane?: (result: PresentGenUi) => void
  /** 可选：Mermaid 图解渲染槽（由宿主提供） */
  renderMermaid?: (source: string) => ReactNode
  /** 可选：外壳模式（card=完整卡片头，minimal=单行轻标题+去双边框+hover动作，bare=无框纯嵌入；优先级高于 result.chrome） */
  chrome?: GenUiChrome
  /** 可选：无外层卡片头/边框的轻量嵌入模式（默认 false；为 true 时等同 chrome="bare"，且默认关闭放大弹层） */
  bare?: boolean
  /** 可选：是否启用「放大查看」弹层（默认 `!bare`；传 `false` 可跳过 `ArtifactZoomSurface`/`createPortal`，兼容 SSR 与原生 HWND 场景） */
  zoomable?: boolean
  className?: string
}
