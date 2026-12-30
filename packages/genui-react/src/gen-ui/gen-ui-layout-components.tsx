import { useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '../primitives/button.js'
import { cn } from '../primitives/cn.js'
import { gapClass, num, rStr, renderGenUiRichText, str } from './gen-ui-helpers.js'
import type { GenUiComponentProps } from './gen-ui-types.js'

export function StackComp({ props, children }: GenUiComponentProps) {
  const horizontal = props.direction === 'horizontal' || props.direction === 'row'
  const wrap = props.wrap !== false
  const align =
    props.align === 'center'
      ? 'items-center'
      : props.align === 'end'
        ? 'items-end'
        : props.align === 'stretch'
          ? 'items-stretch'
          : ''
  return (
    <div className={cn('flex min-w-0', horizontal ? 'flex-row' : 'flex-col', horizontal && wrap ? 'flex-wrap' : '', gapClass(props.gap), align)}>
      {children}
    </div>
  )
}

export function GridComp({ props, children }: GenUiComponentProps) {
  const cols = num(props.columns, 2)
  const colClass =
    cols >= 4
      ? 'grid-cols-1 @md:grid-cols-2 @lg:grid-cols-4'
      : cols === 3
        ? 'grid-cols-1 @md:grid-cols-3'
        : cols === 1
          ? 'grid-cols-1'
          : 'grid-cols-1 @md:grid-cols-2'
  return <div className={cn('grid min-w-0', colClass, gapClass(props.gap))}>{children}</div>
}

function cardToneClass(tone: string): string {
  switch (tone) {
    case 'primary':
      return 'border-primary/30 bg-primary/[0.04]'
    case 'success':
      return 'border-emerald-500/30 bg-emerald-500/[0.04]'
    case 'warning':
      return 'border-amber-500/30 bg-amber-500/[0.04]'
    case 'danger':
      return 'border-destructive/30 bg-destructive/[0.04]'
    default:
      return 'border-border/60 bg-card/70'
  }
}

export function CardComp({ props, children, runtime }: GenUiComponentProps) {
  const scope = runtime.resolvedState
  const eyebrow = rStr(props.eyebrow, scope).trim()
  const title = rStr(props.title, scope).trim()
  const description = rStr(props.description, scope).trim()
  const detail = rStr(props.detail, scope).trim()
  const tone = str(props.tone, 'neutral')
  const tags = Array.isArray(props.tags)
    ? props.tags.map((item) => rStr(item, scope).trim()).filter(Boolean)
    : []
  const [detailOpen, setDetailOpen] = useState(props.defaultOpen === true)
  const hasHeader = Boolean(eyebrow || title || description || tags.length > 0)
  return (
    <div className={cn('min-w-0 rounded-xl border p-3', cardToneClass(tone))} data-testid="gen-ui-card-block">
      {eyebrow ? (
        <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
          {eyebrow}
        </p>
      ) : null}
      {title ? (
        <p className={cn('text-xs font-semibold tracking-tight text-foreground', eyebrow && 'mt-0.5')}>
          {title}
        </p>
      ) : null}
      {description ? (
        <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">{description}</p>
      ) : null}
      {tags.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-1">
          {tags.map((tag, idx) => (
            <span
              key={`${tag}-${idx}`}
              className="rounded-full border border-border/50 bg-muted/50 px-1.5 py-0.5 text-[10px] text-muted-foreground"
            >
              {tag}
            </span>
          ))}
        </div>
      ) : null}
      {detail ? (
        <div className={cn(hasHeader ? 'mt-2 border-t border-border/40 pt-1.5' : '')}>
          <button
            type="button"
            aria-expanded={detailOpen}
            onClick={() => setDetailOpen((v) => !v)}
            data-testid="gen-ui-card-detail-toggle"
            className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-primary/90 hover:text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            <ChevronDown
              className={cn(
                'size-3 transition-transform motion-reduce:transition-none',
                !detailOpen && '-rotate-90',
              )}
            />
            <span>{detailOpen ? '收起详情' : '展开详情'}</span>
          </button>
          {detailOpen ? (
            <div
              data-testid="gen-ui-card-detail"
              className="mt-1.5 space-y-1 break-words text-[11px] leading-relaxed text-foreground/90 [overflow-wrap:anywhere]"
            >
              {renderGenUiRichText(detail)}
            </div>
          ) : null}
        </div>
      ) : null}
      {children ? <div className={cn(hasHeader || detail ? 'mt-2.5' : '', 'min-w-0 space-y-2')}>{children}</div> : null}
    </div>
  )
}

export function TabsComp({ props, childNodes, runtime }: GenUiComponentProps) {
  const fieldId = typeof props.id === 'string' && props.id.trim() ? props.id.trim() : ''
  const rawTabs = Array.isArray(props.tabs) ? props.tabs : []
  const tabs = rawTabs.map((item, idx) => {
    if (typeof item === 'string') return { id: String(idx), label: item }
    const row = (item ?? {}) as Record<string, unknown>
    return { id: str(row.id, String(idx)), label: str(row.label, `标签 ${idx + 1}`) }
  })
  const [localIdx, setLocalIdx] = useState(0)
  const stateTabId = fieldId ? str(runtime.state[fieldId]) : ''
  const controlledIdx = stateTabId ? tabs.findIndex((t) => t.id === stateTabId) : -1
  const rawIdx = controlledIdx >= 0 ? controlledIdx : localIdx
  const safeIdx = rawIdx < tabs.length ? rawIdx : 0
  if (tabs.length === 0) return <>{childNodes}</>
  return (
    <div className="min-w-0 space-y-2" data-testid="gen-ui-tabs">
      <div className="flex flex-wrap gap-1 border-b border-border/50 pb-1.5" role="tablist">
        {tabs.map((tab, idx) => {
          const active = idx === safeIdx
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setLocalIdx(idx)
                if (fieldId) runtime.setField(fieldId, tab.id)
              }}
              className={cn(
                'cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-medium transition-all active:scale-[0.98] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                active
                  ? 'bg-primary text-primary-foreground shadow-2xs'
                  : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
              )}
            >
              {tab.label}
            </button>
          )
        })}
      </div>
      <div className="min-w-0" role="tabpanel">
        {childNodes?.[safeIdx] ?? null}
      </div>
    </div>
  )
}

export function SeparatorComp({ props }: GenUiComponentProps) {
  const label = str(props.label)
  if (!label) return <hr className="border-border/50" />
  return (
    <div className="flex items-center gap-2 py-0.5">
      <div className="h-px flex-1 bg-border/50" />
      <span className="text-[10px] font-medium text-muted-foreground">{label}</span>
      <div className="h-px flex-1 bg-border/50" />
    </div>
  )
}

export function AccordionComp({ props, childNodes, runtime }: GenUiComponentProps) {
  const rawItems = Array.isArray(props.items) ? (props.items as Array<Record<string, unknown>>) : []
  const multiple = props.multiple === true
  const scope = runtime.resolvedState
  const [openIndices, setOpenIndices] = useState<number[]>(() => {
    const initial: number[] = []
    rawItems.forEach((item, idx) => {
      if (item && typeof item === 'object' && item.defaultOpen === true) {
        if (multiple || initial.length === 0) initial.push(idx)
      }
    })
    return initial
  })
  if (rawItems.length === 0) return null
  const toggle = (idx: number) => {
    setOpenIndices((prev) => {
      const has = prev.includes(idx)
      if (multiple) return has ? prev.filter((i) => i !== idx) : [...prev, idx]
      return has ? [] : [idx]
    })
  }
  return (
    <div className="min-w-0 divide-y divide-border/50 overflow-hidden rounded-xl border border-border/60 bg-card/60" data-testid="gen-ui-accordion">
      {rawItems.map((item, idx) => {
        const obj = (item ?? {}) as Record<string, unknown>
        const title = rStr(obj.title, scope, `第 ${idx + 1} 项`)
        const subtitle = rStr(obj.subtitle, scope)
        const badge = rStr(obj.badge, scope)
        const content = rStr(obj.content ?? obj.text, scope)
        const child = childNodes?.[idx]
        const open = openIndices.includes(idx)
        return (
          <div key={str(obj.id, String(idx))} className="min-w-0">
            <button
              type="button"
              aria-expanded={open}
              onClick={() => toggle(idx)}
              className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-xs font-medium text-foreground">{title}</span>
                  {badge ? (
                    <span className="shrink-0 rounded-full border border-border/60 bg-muted/50 px-1.5 py-0.25 text-[10px] font-medium text-muted-foreground">
                      {badge}
                    </span>
                  ) : null}
                </div>
                {subtitle ? <p className="mt-0.5 truncate text-[10px] text-muted-foreground">{subtitle}</p> : null}
              </div>
              <ChevronDown className={cn('size-3.5 shrink-0 text-muted-foreground transition-transform', open ? 'rotate-180' : '')} />
            </button>
            {open ? (
              <div className="space-y-2 border-t border-border/40 bg-background/40 px-3 py-2.5 text-xs leading-relaxed text-foreground/90">
                {content ? <div className="space-y-1 break-words [overflow-wrap:anywhere]">{renderGenUiRichText(content)}</div> : null}
                {child ?? null}
              </div>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}

export function StepperComp({ id: elId, props, childNodes, runtime }: GenUiComponentProps) {
  const fieldId = str(props.id, elId)
  const rawSteps = Array.isArray(props.steps) ? (props.steps as Array<Record<string, unknown>>) : []
  const scope = runtime.resolvedState
  const maxIdx = Math.max(0, rawSteps.length - 1)
  const defaultIdx = Math.min(maxIdx, Math.max(0, Math.trunc(num(props.defaultStep, 0))))
  const [localIdx, setLocalIdx] = useState(defaultIdx)
  const stateRaw = runtime.state[fieldId]
  const currentRaw = typeof stateRaw === 'number' && Number.isFinite(stateRaw) ? Math.trunc(stateRaw) : localIdx
  const activeIdx = rawSteps.length > 0 ? Math.min(maxIdx, Math.max(0, currentRaw)) : 0
  if (rawSteps.length === 0) return null

  const goTo = (next: number) => {
    const clamped = Math.min(maxIdx, Math.max(0, next))
    setLocalIdx(clamped)
    runtime.setField(fieldId, clamped)
  }

  const current = (rawSteps[activeIdx] ?? {}) as Record<string, unknown>
  const stepTitle = rStr(current.title, scope, `步骤 ${activeIdx + 1}`)
  const stepSubtitle = rStr(current.subtitle, scope)
  const stepBadge = rStr(current.badge, scope)
  const stepDesc = rStr(current.description ?? current.content, scope)
  const child = childNodes?.[activeIdx]

  return (
    <div className="min-w-0 space-y-2.5 rounded-xl border border-border/60 bg-card/60 p-3" data-testid="gen-ui-stepper">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-border/45 pb-2.5" role="tablist">
        {rawSteps.map((st, idx) => {
          const obj = (st ?? {}) as Record<string, unknown>
          const title = rStr(obj.title, scope, `${idx + 1}`)
          const isCurrent = idx === activeIdx
          const isDone = idx < activeIdx
          return (
            <button
              key={str(obj.id, String(idx))}
              type="button"
              role="tab"
              aria-selected={isCurrent}
              onClick={() => goTo(idx)}
              className={cn(
                'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-all focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                isCurrent
                  ? 'border-primary/60 bg-primary text-primary-foreground shadow-2xs'
                  : isDone
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                    : 'border-border/50 bg-transparent text-muted-foreground hover:bg-muted/40 hover:text-foreground',
              )}
            >
              <span className="font-mono text-[10px] tabular-nums">{idx + 1}</span>
              <span className="max-w-[10rem] truncate">{title}</span>
            </button>
          )
        })}
      </div>

      <div className="min-w-0 space-y-1.5 px-0.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-foreground">{stepTitle}</p>
            {stepSubtitle ? <p className="text-[11px] text-muted-foreground">{stepSubtitle}</p> : null}
          </div>
          {stepBadge ? (
            <span className="shrink-0 rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
              {stepBadge}
            </span>
          ) : null}
        </div>
        {stepDesc ? (
          <div className="space-y-1 break-words text-xs leading-relaxed text-foreground/90 [overflow-wrap:anywhere]">
            {renderGenUiRichText(stepDesc)}
          </div>
        ) : null}
        {child ?? null}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-border/40 pt-2">
        <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
          步骤 {activeIdx + 1} / {rawSteps.length}
        </span>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={activeIdx <= 0}
            onClick={() => goTo(activeIdx - 1)}
            className="h-6 gap-1 px-2 text-[11px]"
          >
            <ChevronLeft className="size-3" />
            <span>上一步</span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant={activeIdx >= maxIdx ? 'outline' : 'default'}
            disabled={activeIdx >= maxIdx}
            onClick={() => goTo(activeIdx + 1)}
            className="h-6 gap-1 px-2 text-[11px]"
          >
            <span>下一步</span>
            <ChevronRight className="size-3" />
          </Button>
        </div>
      </div>
    </div>
  )
}
