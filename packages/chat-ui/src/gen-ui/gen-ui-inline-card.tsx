import { useMemo } from 'react'
import { LayoutGrid } from 'lucide-react'
import {
  applyPresentGenUiPatch,
  parseGenUiStream,
  toInlinePresentGenUi,
} from '@yitom/contracts'
import { useChatUiContext, type InlineGenUiRenderProps } from '../chat/chat-ui-context.js'
import { BeuiAgentProgress } from '../primitives/BeuiAgentProgress.js'
import { cn } from '../primitives/cn.js'
import {
  RESULT_CARD_HEADER,
  RESULT_CARD_ICON,
  RESULT_CARD_SUMMARY,
  resultCardClassName,
} from '../primitives/result-card.js'
import { GenUiCard } from './gen-ui-card.js'
import type { GenUiCardProps, GenUiCatalog, GenUiState } from './gen-ui-types.js'

export interface InlineGenUiCardProps extends InlineGenUiRenderProps {
  catalog?: GenUiCatalog
  onCallTool?: GenUiCardProps['onCallTool']
  onAction?: (action: string, payload?: Record<string, unknown>) => void
  onStateChange?: GenUiCardProps['onStateChange']
  renderHeaderActions?: GenUiCardProps['renderHeaderActions']
  initialState?: GenUiState
  bare?: boolean
  zoomable?: boolean
  className?: string
}

/**
 * 正文内联 ```` ```gen-ui ```` 流式交互卡片：
 * 边流式输出 JSONL 边渐进生长组件树，未闭合期自动 `inert` 防误触；
 * 若模型写出完整 JSON 或嵌套树，闭合时自动走宽容归一化渲染。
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

  // 未闭合流式期间按最后一次换行截断，避免行中逐 token 重算整张组件树
  const effectiveRaw = closed
    ? raw
    : (() => {
        const lastNl = raw.lastIndexOf('\n')
        return lastNl >= 0 ? raw.slice(0, lastNl + 1) : ''
      })()
  const parsed = useMemo(() => parseGenUiStream(effectiveRaw, { closed }), [effectiveRaw, closed])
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

  const present = useMemo(() => {
    let cur = toInlinePresentGenUi(cardId, parsed)
    if (!cur || !patches?.length) return cur
    for (const patchEnv of patches) {
      const applied = applyPresentGenUiPatch(cur, patchEnv)
      if (applied.ok) cur = applied.value
    }
    return cur
  }, [cardId, parsed, patches])

  if (parsed.failed) {
    return (
      <div
        role="status"
        data-testid="gen-ui-inline-error"
        className={cn(
          'rounded-xl border border-border/60 bg-card px-3 py-2 text-xs text-muted-foreground',
          className,
        )}
      >
        暂时无法渲染交互卡片。
      </div>
    )
  }

  if (!present) {
    if (bare) {
      return (
        <div
          data-testid="gen-ui-inline-skeleton"
          aria-busy="true"
          className={cn('space-y-2 rounded-xl border border-border/60 bg-card p-3', className)}
        >
          <div className="h-4 w-1/3 animate-pulse rounded bg-muted/50 motion-reduce:animate-none" />
          <BeuiAgentProgress label="正在生成交互视图…" elapsedSeconds={null} />
        </div>
      )
    }
    return (
      <div
        data-testid="gen-ui-inline-skeleton"
        aria-busy="true"
        className={cn('@container', resultCardClassName(className))}
      >
        <div className={RESULT_CARD_HEADER}>
          <div className="flex min-w-0 items-center gap-2">
            <div className={RESULT_CARD_ICON}>
              <LayoutGrid className="size-3.5" />
            </div>
            <div className="min-w-0 flex-1">
              <h4 className="truncate text-xs font-semibold tracking-tight text-foreground">
                {parsed.title}
              </h4>
              <p className={RESULT_CARD_SUMMARY}>
                {parsed.summary ? parsed.summary : '正在生成交互视图…'}
              </p>
            </div>
          </div>
        </div>
        <div className="space-y-2 p-3">
          <div className="h-4 w-1/3 animate-pulse rounded bg-muted/50 motion-reduce:animate-none" />
          <div className="h-10 w-full animate-pulse rounded-lg bg-muted/50 motion-reduce:animate-none" />
          <BeuiAgentProgress label="正在生成交互视图…" elapsedSeconds={null} />
        </div>
      </div>
    )
  }

  const effectiveOnCallTool = onCallTool ?? onGenUiCallTool
  const effectiveOnAction =
    onAction || onGenUiAction
      ? (action: string, payload?: Record<string, unknown>) => {
          onAction?.(action, payload)
          onGenUiAction?.(action, payload, { cardId, title: parsed.title })
        }
      : undefined
  const effectiveOnStateChange =
    onStateChange || onGenUiStateChange
      ? (s: GenUiState, rs: GenUiState) => {
          onStateChange?.(s, rs)
          onGenUiStateChange?.(cardId, s, rs)
        }
      : undefined

  return (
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
      onAction={effectiveOnAction}
      renderHeaderActions={isStreaming ? undefined : renderHeaderActions}
      renderMermaid={renderMermaid}
      bare={bare}
      zoomable={zoomable}
      className={className}
    />
  )
}
