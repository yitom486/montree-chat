import { useMemo } from 'react'
import {
  applyPresentGenUiPatch,
  parseGenUiStream,
  toInlinePresentGenUi,
  type GenUiChrome,
} from '@yitom/contracts'
import { useChatUiContext, type InlineGenUiRenderProps } from '../chat/chat-ui-context.js'
import { cn } from '../primitives/cn.js'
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
    const resolvedSkeletonChrome: GenUiChrome = bare ? 'bare' : (chrome ?? parsed.chrome ?? 'minimal')
    if (resolvedSkeletonChrome === 'bare') {
      return (
        <div
          data-testid="gen-ui-inline-skeleton"
          aria-busy="true"
          className={cn('space-y-2 py-1', className)}
        >
          <div className="h-3.5 w-1/3 animate-pulse rounded bg-muted/50 motion-reduce:animate-none" />
          <div className="h-8 w-full animate-pulse rounded-lg bg-muted/40 motion-reduce:animate-none" />
        </div>
      )
    }
    return (
      <div
        data-testid="gen-ui-inline-skeleton"
        aria-busy="true"
        className={cn(
          '@container rounded-xl border border-border/45 bg-card/50 px-3 py-2.5 space-y-2',
          className,
        )}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <h4 className="truncate text-xs font-semibold tracking-tight text-foreground/90">
            {parsed.title}
          </h4>
          {parsed.summary ? (
            <span className="truncate text-[11px] text-muted-foreground">· {parsed.summary}</span>
          ) : null}
          <span
            aria-label="正在生成"
            className="inline-block size-1.5 shrink-0 animate-pulse rounded-full bg-primary/70 motion-reduce:animate-none"
          />
        </div>
        <div className="h-9 w-full animate-pulse rounded-lg bg-muted/45 motion-reduce:animate-none" />
      </div>
    )
  }

  const effectiveChrome: GenUiChrome = bare ? 'bare' : (chrome ?? present.chrome ?? 'minimal')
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
      chrome={effectiveChrome}
      bare={bare}
      zoomable={zoomable}
      className={className}
    />
  )
}
