import { useMemo } from 'react'
import type { GenUiChrome } from '@yitom/contracts'
import { GenUiSource } from '@yitom/genui-react'
import { useChatUiContext, type InlineGenUiRenderProps } from '../chat/chat-ui-context.js'
import { GenUiCard } from './gen-ui-card.js'
import type { GenUiCardProps, GenUiCatalog, GenUiState } from './gen-ui-types.js'

export interface InlineGenUiCardProps extends InlineGenUiRenderProps {
  catalog?: GenUiCatalog
  onCallTool?: GenUiCardProps['onCallTool']
  onAction?: (action: string, payload?: Record<string, unknown>) => void
  onStateChange?: GenUiCardProps['onStateChange']
  renderHeaderActions?: GenUiCardProps['renderHeaderActions']
  initialState?: GenUiState
  /** 内联流式卡默认走 minimal 轻壳（可传 card 或 bare 覆盖） */
  chrome?: GenUiChrome
  bare?: boolean
  zoomable?: boolean
  className?: string
}

/**
 * 正文内联 ```` ```gen-ui ```` 流式交互卡片：
 * 默认采用 minimal 轻壳融入正文，边流式输出 JSONL 边渐进生长组件树，未闭合期自动 `inert` 防误触；
 * 支持免写 root/id/children 的极简顺序元素行，闭合时也兼容整块 JSON 与嵌套树归一化。
 */
export function InlineGenUiCard({
  cardId,
  raw,
  closed,
  streaming,
  patches,
  threadId = '',
  prompting,
  onSubmit,
  catalog,
  onCallTool,
  onAction,
  onStateChange,
  renderHeaderActions,
  initialState,
  chrome,
  bare,
  zoomable,
  className,
}: InlineGenUiCardProps) {
  const {
    genUiCatalog,
    onGenUiCallTool,
    onGenUiAction,
    onGenUiStateChange,
    getGenUiInitialState,
    renderMermaid,
  } = useChatUiContext()

  const isStreaming = !closed && streaming

  const mergedCatalog = useMemo<GenUiCatalog | undefined>(() => {
    const ctxCat = genUiCatalog as GenUiCatalog | undefined
    if (ctxCat && catalog) return { ...ctxCat, ...catalog }
    return catalog ?? ctxCat
  }, [catalog, genUiCatalog])

  const effectiveInitialState = useMemo(
    () => initialState ?? getGenUiInitialState?.(cardId),
    [cardId, getGenUiInitialState, initialState],
  )

  const effectiveOnCallTool = onCallTool ?? onGenUiCallTool
  const effectiveOnStateChange =
    onStateChange || onGenUiStateChange
      ? (s: GenUiState, rs: GenUiState) => {
          onStateChange?.(s, rs)
          onGenUiStateChange?.(cardId, s, rs)
        }
      : undefined

  return (
    <GenUiSource cardId={cardId} raw={raw} closed={closed} patches={patches}
      chrome={chrome} bare={bare} className={className}>
      {(present, title) => (
        <GenUiCard
          result={present}
          threadId={threadId}
          streaming={isStreaming}
          prompting={prompting}
          initialState={effectiveInitialState}
          onStateChange={effectiveOnStateChange}
          catalog={mergedCatalog}
          onSubmit={onSubmit}
          onCallTool={effectiveOnCallTool}
          onAction={onAction || onGenUiAction ? (action, payload) => {
            onAction?.(action, payload)
            onGenUiAction?.(action, payload, { cardId, title })
          } : undefined}
          renderHeaderActions={isStreaming ? undefined : renderHeaderActions}
          renderMermaid={renderMermaid}
          chrome={bare ? 'bare' : (chrome ?? present.chrome ?? 'minimal')}
          bare={bare}
          zoomable={zoomable}
          className={className}
        />
      )}
    </GenUiSource>
  )
}
