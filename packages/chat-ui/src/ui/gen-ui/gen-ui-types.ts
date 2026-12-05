import type { ComponentType, ReactNode } from 'react'
import type { GenUiSpec, PresentGenUi } from '@yitom/contracts'
import type { GenerativeSubmitPayload } from '../component-ui-card.js'

export type GenUiState = Record<string, unknown>

export interface GenUiRuntimeContext {
  result: PresentGenUi
  state: GenUiState
  resolvedState: GenUiState
  disabled: boolean
  prompting: boolean
  submitting: boolean
  submittingButtonId: string | null
  submittedButtonId: string | null
  setField: (id: string, value: unknown) => void
  resetState: () => void
  patchState: (patch: Record<string, unknown>) => void
  submit: (payload?: Record<string, unknown>, buttonLabel?: string, buttonId?: string) => void
  triggerAction?: (action: string, payload?: Record<string, unknown>) => void
  /** 可选：Mermaid 图解渲染槽（由宿主 `<MermaidBlock />` 或 ChatUiContext 提供） */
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
  threadId?: string
  prompting?: boolean
  /** 宿主扩展组件目录（同名时覆盖默认组件，新增即扩展领域能力） */
  catalog?: GenUiCatalog
  onSubmit?: (payload: GenerativeSubmitPayload) => void | Promise<void>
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
  /** 可选：Mermaid 图解渲染槽（缺省读取 ChatUiContext.renderMermaid） */
  renderMermaid?: (source: string) => ReactNode
  /** 可选：无外层卡片头/边框的轻量嵌入模式（默认 false；为 true 时不渲染顶部标题栏与外框，且默认关闭放大弹层） */
  bare?: boolean
  /** 可选：是否启用「放大查看」弹层（默认 `!bare`；传 `false` 可跳过 `ArtifactZoomSurface`/`createPortal`，兼容 SSR 与原生 HWND 场景） */
  zoomable?: boolean
  className?: string
}

export function collectInitialGenUiState(spec: GenUiSpec): GenUiState {
  const next: GenUiState = { ...(spec.state ?? {}) }
  for (const el of Object.values(spec.elements)) {
    const p = el.props ?? {}
    const id = typeof p.id === 'string' && p.id.trim() ? p.id.trim() : ''
    if (!id || id in next) continue
    if (el.type === 'Select') {
      const multi = p.multi === true
      if (multi) {
        next[id] = Array.isArray(p.defaultValue) ? p.defaultValue.map(String) : []
      } else {
        next[id] = typeof p.defaultValue === 'string' ? p.defaultValue : ''
      }
    } else if (el.type === 'Slider') {
      const min = typeof p.min === 'number' && Number.isFinite(p.min) ? p.min : 0
      const def = typeof p.defaultValue === 'number' && Number.isFinite(p.defaultValue) ? p.defaultValue : min
      next[id] = def
    } else if (el.type === 'Input') {
      next[id] = typeof p.defaultValue === 'string' ? p.defaultValue : ''
    } else if (el.type === 'Switch') {
      next[id] = p.defaultValue === true
    } else if (el.type === 'Stepper') {
      const steps = Array.isArray(p.steps) ? p.steps : []
      const rawDef = typeof p.defaultStep === 'number' && Number.isFinite(p.defaultStep) ? Math.trunc(p.defaultStep) : 0
      next[id] = steps.length > 0 ? Math.min(Math.max(0, rawDef), steps.length - 1) : Math.max(0, rawDef)
    } else if (el.type === 'Checklist' && Array.isArray(p.items)) {
      const checked: string[] = []
      for (const item of p.items) {
        if (item && typeof item === 'object' && (item as Record<string, unknown>).checked === true) {
          const itemId = String((item as Record<string, unknown>).id ?? (item as Record<string, unknown>).label ?? '')
          if (itemId) checked.push(itemId)
        }
      }
      next[id] = checked
    }
  }
  return next
}
