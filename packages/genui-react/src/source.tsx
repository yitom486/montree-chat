import { useId, useMemo, type ReactNode } from 'react'
import {
  applyPresentGenUiPatch, parseGenUiStream, toInlinePresentGenUi, type PresentGenUi,
  type PresentGenUiPatchEnvelope, type GenUiChrome,
} from '@yitom/genui-core'
import { cn } from './primitives/cn.js'
import { GenUiCard } from './gen-ui/gen-ui-card.js'
import type { GenUiCardProps } from './gen-ui/gen-ui-types.js'

export interface GenUiSourceProps {
  cardId: string
  raw: string
  closed: boolean
  patches?: readonly PresentGenUiPatchEnvelope[]
  chrome?: GenUiChrome
  bare?: boolean
  className?: string
  children: (result: PresentGenUi, title: string) => ReactNode
}

/** Render a fenced body after the host has removed its transport framing. */
export function GenUiSource({
  cardId, raw, closed, patches, chrome, bare, className, children,
}: GenUiSourceProps) {
  // 未闭合流式期间按最后一次换行截断，避免行中逐 token 重算整张组件树
  const effectiveRaw = closed
    ? raw
    : (() => {
        const lastNl = raw.lastIndexOf('\n')
        return lastNl >= 0 ? raw.slice(0, lastNl + 1) : ''
      })()
  const parsed = useMemo(() => parseGenUiStream(effectiveRaw, { closed }), [effectiveRaw, closed])

  const present = useMemo(() => {
    let cur = toInlinePresentGenUi(cardId, parsed)
    if (!cur || !patches?.length) return cur
    for (const patchEnv of patches) {
      if (patchEnv.targetId !== cardId) continue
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

  return children(present, parsed.title)
}

export interface GenUIProps extends Omit<GenUiCardProps, 'result'> {
  source: string
  cardId?: string
  patches?: readonly PresentGenUiPatchEnvelope[]
}

/** A running stream is inert. Pass the accumulated JSONL source on each update. */
export function GenUI({ source, cardId, patches, streaming = false, ...props }: GenUIProps) {
  const fallbackId = useId()
  return (
    <GenUiSource cardId={cardId ?? fallbackId} raw={source} closed={!streaming}
      patches={patches} chrome={props.chrome} bare={props.bare} className={props.className}>
      {(result) => <GenUiCard {...props} result={result} streaming={streaming}
        renderHeaderActions={streaming ? undefined : props.renderHeaderActions}
        onOpenInPane={streaming ? undefined : props.onOpenInPane}
        chrome={props.chrome ?? result.chrome ?? 'minimal'} />}
    </GenUiSource>
  )
}
