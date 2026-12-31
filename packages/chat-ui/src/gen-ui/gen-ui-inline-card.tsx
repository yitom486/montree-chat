import { memo, useMemo } from 'react'
import type { GenUiChrome } from '@yitom/contracts'
import { GenUiSource } from '@yitom/genui-react'
import { useChatUiContext, type InlineGenUiOptions, type InlineGenUiRenderProps } from '../chat/chat-ui-context.js'
import { GenUiCard } from './gen-ui-card.js'
import type { GenUiCardProps, GenUiCatalog, GenUiState } from './gen-ui-types.js'

// Incomplete JSONL fragments keep the same parsed snapshot. Build action
// closures inside this boundary so they don't invalidate that fast path.
const PreviewCard = memo(function PreviewCard({
  sourceTitle, onAction, ...props
}: GenUiCardProps & { sourceTitle: string }) {
  const { onGenUiAction } = useChatUiContext()
  return <GenUiCard {...props} onAction={onAction || onGenUiAction ? (action, payload) => {
    onAction?.(action, payload)
    onGenUiAction?.(action, payload, { cardId: props.result.id, title: sourceTitle })
  } : undefined} />
})

export interface InlineGenUiCardProps extends InlineGenUiRenderProps, InlineGenUiOptions {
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
  autoRepair,
  strictComputed,
  onTruncation,
  onArrayTruncation,
  onParseResult,
  onDiagnostics,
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
    genUiOptions,
    genUiCatalog,
    onGenUiCallTool,
    onGenUiStateChange,
    getGenUiInitialState,
    renderMermaid,
  } = useChatUiContext()

  const report = onParseResult ?? genUiOptions?.onParseResult
  const diagnose = onDiagnostics ?? genUiOptions?.onDiagnostics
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
  const effectiveOnStateChange = useMemo(() =>
    onStateChange || onGenUiStateChange
      ? (s: GenUiState, rs: GenUiState) => {
          onStateChange?.(s, rs)
          onGenUiStateChange?.(cardId, s, rs)
        }
      : undefined, [cardId, onStateChange, onGenUiStateChange])

  return (
    <GenUiSource key={threadId} cardId={cardId} raw={raw} closed={closed} patches={patches}
      autoRepair={autoRepair ?? genUiOptions?.autoRepair}
      onTruncation={onTruncation ?? genUiOptions?.onTruncation}
      onArrayTruncation={onArrayTruncation ?? genUiOptions?.onArrayTruncation}
      onDiagnostics={diagnose ? snapshot => diagnose({ ...snapshot, threadId }) : undefined}
      onParseResult={report ? result => report(result, { cardId, threadId, closed }) : undefined}
      chrome={chrome} bare={bare} className={className}>
      {(present, title) => (
        <PreviewCard
          result={present}
          strictComputed={strictComputed ?? genUiOptions?.strictComputed}
          threadId={threadId}
          streaming={isStreaming}
          prompting={prompting}
          initialState={effectiveInitialState}
          onStateChange={effectiveOnStateChange}
          catalog={mergedCatalog}
          onSubmit={onSubmit}
          onCallTool={effectiveOnCallTool}
          sourceTitle={title}
          onAction={onAction}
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
