import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpDown,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  GitCommit,
  Info,
  Loader2,
  Minus,
  RefreshCw,
  RotateCcw,
  Send,
} from 'lucide-react'
import { Button } from '../button.js'
import { cn } from '../cn.js'
import { GenUiChart, type GenUiChartSeries } from './gen-ui-chart.js'
import { resolveGenUiValue } from './gen-ui-expr.js'
import type { GenUiCatalog, GenUiComponentProps } from './gen-ui-types.js'

function str(v: unknown, fallback = ''): string {
  if (typeof v === 'string') return v
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  return fallback
}

function num(v: unknown, fallback: number): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'string' && v.trim() !== '') {
    const parsed = Number(v)
    if (Number.isFinite(parsed)) return parsed
  }
  return fallback
}

function rStr(v: unknown, scope: Record<string, unknown>, fallback = ''): string {
  return str(resolveGenUiValue(v, scope), fallback)
}

function rNum(v: unknown, scope: Record<string, unknown>, fallback: number): number {
  return num(resolveGenUiValue(v, scope), fallback)
}

function gapClass(gap: unknown): string {
  if (gap === 'sm') return 'gap-1.5'
  if (gap === 'lg') return 'gap-4'
  return 'gap-2.5'
}

function renderInlineFormattedText(text: string): ReactNode {
  if (!text) return null
  if (!text.includes('`') && !text.includes('*')) return text
  const parts = text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g)
  if (parts.length <= 1) return text
  return parts.map((part, idx) => {
    if (!part) return null
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return (
        <code
          key={idx}
          className="rounded bg-muted/70 px-1 py-0.5 font-mono text-[0.9em] text-foreground"
        >
          {part.slice(1, -1)}
        </code>
      )
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return (
        <strong key={idx} className="font-semibold text-foreground">
          {part.slice(2, -2)}
        </strong>
      )
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length >= 2) {
      return (
        <em key={idx} className="italic">
          {part.slice(1, -1)}
        </em>
      )
    }
    return <Fragment key={idx}>{part}</Fragment>
  })
}

// ── Layout ──

function StackComp({ props, children }: GenUiComponentProps) {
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

function GridComp({ props, children }: GenUiComponentProps) {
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

function CardComp({ props, children }: GenUiComponentProps) {
  const title = str(props.title)
  const description = str(props.description)
  return (
    <div className="min-w-0 rounded-xl border border-border/60 bg-card/70 p-3 shadow-2xs">
      {title ? <p className="text-xs font-semibold tracking-tight text-foreground">{title}</p> : null}
      {description ? <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">{description}</p> : null}
      {children ? <div className={cn(title || description ? 'mt-2.5' : '', 'min-w-0 space-y-2')}>{children}</div> : null}
    </div>
  )
}

function TabsComp({ props, childNodes, runtime }: GenUiComponentProps) {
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

function SeparatorComp({ props }: GenUiComponentProps) {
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

// ── Typography & Status ──

function TextComp({ props, runtime }: GenUiComponentProps) {
  const content = rStr(props.content ?? props.text, runtime.resolvedState)
  const variant = str(props.variant, 'body')
  return (
    <p
      className={cn(
        'break-words [overflow-wrap:anywhere]',
        variant === 'title' ? 'text-sm font-semibold tracking-tight text-foreground' : null,
        variant === 'subtitle' ? 'text-xs font-medium text-foreground/90' : null,
        variant === 'muted' ? 'text-[11px] leading-relaxed text-muted-foreground' : null,
        variant === 'caption' ? 'text-[10px] text-muted-foreground' : null,
        variant === 'body' ? 'text-xs leading-relaxed text-foreground/90' : null,
      )}
    >
      {renderInlineFormattedText(content)}
    </p>
  )
}

function AccordionComp({ props, childNodes, runtime }: GenUiComponentProps) {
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
                {content ? <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{renderInlineFormattedText(content)}</p> : null}
                {child ?? null}
              </div>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}

function StepperComp({ id: elId, props, childNodes, runtime }: GenUiComponentProps) {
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
    <div className="min-w-0 space-y-2.5 rounded-xl border border-border/60 bg-card/70 p-3" data-testid="gen-ui-stepper">
      <div className="flex flex-wrap items-center gap-1.5" role="tablist">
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
                    : 'border-border/60 bg-background/70 text-muted-foreground hover:text-foreground',
              )}
            >
              <span className="font-mono text-[10px]">{idx + 1}</span>
              <span className="max-w-[10rem] truncate">{title}</span>
            </button>
          )
        })}
      </div>

      <div className="min-w-0 space-y-1.5 rounded-lg border border-border/50 bg-background/60 p-2.5">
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
          <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-foreground/90 [overflow-wrap:anywhere]">
            {renderInlineFormattedText(stepDesc)}
          </p>
        ) : null}
        {child ?? null}
      </div>

      <div className="flex items-center justify-between gap-2 pt-0.5">
        <span className="font-mono text-[10px] text-muted-foreground">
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

function FlipCardComp({ props, runtime }: GenUiComponentProps) {
  const scope = runtime.resolvedState
  const rawCards = Array.isArray(props.cards)
    ? (props.cards as Array<Record<string, unknown>>)
    : props.front !== undefined || props.back !== undefined
      ? [props]
      : []
  const [flipped, setFlipped] = useState<Set<number>>(() => new Set())
  if (rawCards.length === 0) return null
  const cols = num(props.columns, rawCards.length > 1 ? 2 : 1)
  const colClass =
    cols >= 3
      ? 'grid-cols-1 @md:grid-cols-3'
      : cols === 2
        ? 'grid-cols-1 @md:grid-cols-2'
        : 'grid-cols-1'
  const toggle = (idx: number) => {
    setFlipped((prev) => {
      const next = new Set(prev)
      if (next.has(idx)) next.delete(idx)
      else next.add(idx)
      return next
    })
  }
  return (
    <div className={cn('grid min-w-0 gap-2', colClass)} data-testid="gen-ui-flipcard">
      {rawCards.map((card, idx) => {
        const obj = (card ?? {}) as Record<string, unknown>
        const front = rStr(obj.front, scope)
        const back = rStr(obj.back, scope)
        const tag = rStr(obj.tag, scope)
        const hint = rStr(obj.hint, scope)
        const isBack = flipped.has(idx)
        return (
          <button
            key={str(obj.id, String(idx))}
            type="button"
            aria-pressed={isBack}
            onClick={() => toggle(idx)}
            className={cn(
              'flex min-h-[88px] w-full cursor-pointer flex-col justify-between rounded-xl border p-3 text-left transition-all focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
              isBack
                ? 'border-primary/40 bg-primary/6 text-foreground'
                : 'border-border/60 bg-card/70 text-foreground hover:border-border hover:bg-card',
            )}
          >
            <div className="flex items-center justify-between gap-2">
              {tag ? (
                <span className="rounded-full border border-border/60 bg-background/80 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                  {tag}
                </span>
              ) : (
                <span className="text-[10px] font-medium text-muted-foreground">
                  {isBack ? '背面解析' : '正面'}
                </span>
              )}
              <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
                <RefreshCw className="size-2.5" />
                {isBack ? '点击翻回' : '点击翻转'}
              </span>
            </div>
            <div className="my-2 text-xs leading-relaxed">
              {renderInlineFormattedText(isBack ? back : front)}
            </div>
            {hint && !isBack ? (
              <p className="text-[10px] text-muted-foreground">{hint}</p>
            ) : (
              <span className="text-[10px] text-muted-foreground/70">{isBack ? '已翻转' : ' '}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}

function KeyValueComp({ props, runtime }: GenUiComponentProps) {
  const scope = runtime.resolvedState
  const rawItems = Array.isArray(props.items) ? (props.items as Array<Record<string, unknown>>) : []
  if (rawItems.length === 0) return null
  const cols = num(props.columns, 2)
  const colClass =
    cols >= 3
      ? 'grid-cols-1 @md:grid-cols-3'
      : cols === 1
        ? 'grid-cols-1'
        : 'grid-cols-1 @md:grid-cols-2'
  return (
    <div className={cn('grid min-w-0 gap-2', colClass)} data-testid="gen-ui-keyvalue">
      {rawItems.map((item, idx) => {
        const obj = (item ?? {}) as Record<string, unknown>
        const label = rStr(obj.label ?? obj.key, scope)
        const val = rStr(obj.value, scope, '—')
        const hint = rStr(obj.hint, scope)
        const tone = rStr(obj.tone, scope)
        const borderCls =
          tone === 'primary'
            ? 'border-primary/30 bg-primary/5'
            : tone === 'success'
              ? 'border-emerald-500/30 bg-emerald-500/5'
              : tone === 'warning'
                ? 'border-amber-500/30 bg-amber-500/5'
                : tone === 'danger'
                  ? 'border-destructive/30 bg-destructive/5'
                  : 'border-border/60 bg-card/60'
        return (
          <div key={`${label}-${idx}`} className={cn('min-w-0 rounded-lg border px-2.5 py-2', borderCls)}>
            <p className="truncate text-[10px] font-medium text-muted-foreground">{label}</p>
            <p className="mt-0.5 break-words text-xs font-medium text-foreground [overflow-wrap:anywhere]">
              {renderInlineFormattedText(val)}
            </p>
            {hint ? <p className="mt-0.5 text-[10px] text-muted-foreground/85">{hint}</p> : null}
          </div>
        )
      })}
    </div>
  )
}

function DiagramComp({ props, runtime }: GenUiComponentProps) {
  const scope = runtime.resolvedState
  const rawCode = rStr(props.code ?? props.mermaid ?? props.source, scope)
  const cleanCode = rawCode
    .replace(/^```(?:mermaid)?[\r\n]*/i, '')
    .replace(/^mermaid[\r\n]+/i, '')
    .replace(/[\r\n]*```\s*$/i, '')
    .trim()
  const title = rStr(props.title, scope)
  const caption = rStr(props.caption, scope)
  const [copied, setCopied] = useState(false)
  if (!cleanCode) return null
  const copy = () => {
    void navigator.clipboard?.writeText(cleanCode).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    }).catch(() => {})
  }
  return (
    <div className="min-w-0 overflow-hidden rounded-xl border border-border/60 bg-card/60" data-testid="gen-ui-diagram">
      <div className="flex items-center justify-between gap-2 border-b border-border/40 px-2.5 py-1.5 text-[11px]">
        <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-foreground/90">
          <GitCommit className="size-3.5 shrink-0 text-primary" />
          <span className="truncate">{title || '图解视图'}</span>
        </span>
        <button
          type="button"
          onClick={copy}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground"
        >
          {copied ? <Check className="size-3 text-emerald-500" /> : <Copy className="size-3" />}
          <span>{copied ? '已复制' : '复制 Mermaid'}</span>
        </button>
      </div>
      <div className="min-w-0 p-2.5">
        {runtime.renderMermaid ? (
          runtime.renderMermaid(cleanCode)
        ) : (
          <pre className="max-h-60 overflow-auto rounded bg-muted/40 p-2 font-mono text-[10px] leading-relaxed text-foreground">
            {cleanCode}
          </pre>
        )}
        {caption ? <p className="mt-1.5 text-[10px] text-muted-foreground">{caption}</p> : null}
      </div>
    </div>
  )
}

function SwitchComp({ id: elId, props, runtime }: GenUiComponentProps) {
  const fieldId = str(props.id, elId)
  const label = str(props.label, fieldId)
  const description = str(props.description)
  const checked = typeof runtime.state[fieldId] === 'boolean'
    ? (runtime.state[fieldId] as boolean)
    : props.defaultValue === true
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-card/60 px-2.5 py-2">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-foreground/90">{label}</p>
        {description ? <p className="mt-0.5 text-[10px] text-muted-foreground">{description}</p> : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        data-testid="gen-ui-switch"
        onClick={() => runtime.setField(fieldId, !checked)}
        className={cn(
          'relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
          checked ? 'border-primary bg-primary' : 'border-border bg-muted',
        )}
      >
        <span
          className={cn(
            'pointer-events-none block size-3.5 rounded-full bg-background shadow-xs transition-transform',
            checked ? 'translate-x-4' : 'translate-x-0.5',
          )}
        />
      </button>
    </div>
  )
}

function BadgeComp({ props, runtime }: GenUiComponentProps) {
  const label = rStr(props.label ?? props.text, runtime.resolvedState)
  const tone = rStr(props.tone, runtime.resolvedState, 'neutral')
  const toneClass =
    tone === 'primary'
      ? 'border-primary/30 bg-primary/10 text-primary'
      : tone === 'success'
        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
        : tone === 'warning'
          ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400'
          : tone === 'danger'
            ? 'border-destructive/30 bg-destructive/10 text-destructive'
            : 'border-border/60 bg-muted/50 text-muted-foreground'
  return (
    <span className={cn('inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium', toneClass)}>
      {label}
    </span>
  )
}

function CalloutComp({ props, children, runtime }: GenUiComponentProps) {
  const title = rStr(props.title, runtime.resolvedState)
  const content = rStr(props.content ?? props.text, runtime.resolvedState)
  const tone = rStr(props.tone, runtime.resolvedState, 'info')
  const cfg =
    tone === 'success'
      ? { cls: 'border-emerald-500/30 bg-emerald-500/8 text-emerald-800 dark:text-emerald-300', Icon: CheckCircle2 }
      : tone === 'warning'
        ? { cls: 'border-amber-500/30 bg-amber-500/8 text-amber-800 dark:text-amber-300', Icon: AlertTriangle }
        : tone === 'danger'
          ? { cls: 'border-destructive/30 bg-destructive/8 text-destructive', Icon: AlertCircle }
          : { cls: 'border-primary/25 bg-primary/6 text-foreground', Icon: Info }
  const Icon = cfg.Icon
  return (
    <div className={cn('flex items-start gap-2 rounded-lg border px-3 py-2 text-xs', cfg.cls)}>
      <Icon className="mt-0.5 size-3.5 shrink-0" />
      <div className="min-w-0 flex-1 space-y-0.5">
        {title ? <p className="font-semibold">{title}</p> : null}
        {content ? <p className="text-[11px] leading-relaxed opacity-90">{content}</p> : null}
        {children}
      </div>
    </div>
  )
}

function ProgressComp({ props, runtime }: GenUiComponentProps) {
  const scope = runtime.resolvedState
  const label = rStr(props.label, scope)
  const valueFrom = typeof props.valueFrom === 'string' ? props.valueFrom.trim() : ''
  const rawValue = valueFrom && valueFrom in scope ? scope[valueFrom] : props.value
  const value = rNum(rawValue, scope, 0)
  const max = Math.max(1, rNum(props.max, scope, 100))
  const pct = Math.min(100, Math.max(0, (value / max) * 100))
  return (
    <div className="min-w-0 space-y-1">
      {label || props.showValue !== false ? (
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="truncate font-medium text-foreground/90">{label}</span>
          {props.showValue !== false ? (
            <span className="shrink-0 font-mono text-[10px] text-muted-foreground">{Math.round(pct)}%</span>
          ) : null}
        </div>
      ) : null}
      <div className="h-2 w-full overflow-hidden rounded-full bg-muted/70">
        <div className="h-full rounded-full bg-primary transition-all duration-300" style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

// ── Data & Visualization ──

function MetricComp({ props, runtime }: GenUiComponentProps) {
  const scope = runtime.resolvedState
  const label = rStr(props.label, scope)
  const valueFrom = typeof props.valueFrom === 'string' ? props.valueFrom.trim() : ''
  const rawValue = valueFrom && valueFrom in scope ? scope[valueFrom] : props.value
  const value = rStr(rawValue, scope)
  const delta = rStr(props.delta ?? props.change, scope)
  const hint = rStr(props.hint, scope)
  const trend = rStr(props.trend, scope, 'neutral')
  const trendCls =
    trend === 'up'
      ? 'text-emerald-600 dark:text-emerald-400'
      : trend === 'down'
        ? 'text-destructive'
        : 'text-muted-foreground'
  return (
    <div className="min-w-0 rounded-xl border border-border/60 bg-card/70 px-3 py-2.5" data-testid="gen-ui-metric">
      <p className="truncate text-[11px] text-muted-foreground">{label}</p>
      <div className="mt-1 flex items-baseline justify-between gap-2">
        <span className="truncate text-lg font-semibold tracking-tight text-foreground">{value}</span>
        {delta ? (
          <span className={cn('inline-flex shrink-0 items-center gap-0.5 text-[11px] font-medium', trendCls)}>
            {trend === 'up' ? <ArrowUpRight className="size-3" /> : trend === 'down' ? <ArrowDownRight className="size-3" /> : <Minus className="size-3" />}
            {delta}
          </span>
        ) : null}
      </div>
      {hint ? <p className="mt-0.5 truncate text-[10px] text-muted-foreground/80">{hint}</p> : null}
    </div>
  )
}

function TableComp({ props, runtime }: GenUiComponentProps) {
  const scope = runtime.resolvedState
  const rawCols = Array.isArray(props.columns) ? props.columns : []
  const rawRowsInput = Array.isArray(props.rows) ? (props.rows as Array<Record<string, unknown>>) : []
  const rawRows = useMemo(
    () =>
      rawRowsInput.map((row) => {
        if (!row || typeof row !== 'object') return row
        let changed = false
        const out: Record<string, unknown> = { ...row }
        for (const [k, v] of Object.entries(row)) {
          if (typeof v === 'string' && v.includes('{{')) {
            out[k] = resolveGenUiValue(v, scope)
            changed = true
          }
        }
        return changed ? out : row
      }),
    [rawRowsInput, scope],
  )
  const columns = useMemo(() => {
    if (rawCols.length > 0) {
      return rawCols.map((c) => {
        if (typeof c === 'string') return { key: c, label: c, align: 'left' as const }
        const obj = (c ?? {}) as Record<string, unknown>
        return {
          key: str(obj.key),
          label: str(obj.label ?? obj.key),
          align: obj.align === 'right' ? ('right' as const) : ('left' as const),
        }
      })
    }
    const first = rawRows[0]
    return first ? Object.keys(first).map((k) => ({ key: k, label: k, align: 'left' as const })) : []
  }, [rawCols, rawRows])

  const sortable = props.sortable !== false
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(null)
  const sortedRows = useMemo(() => {
    if (!sort) return rawRows
    const copy = [...rawRows]
    copy.sort((a, b) => {
      const av = a[sort.key]
      const bv = b[sort.key]
      const an = typeof av === 'number' ? av : Number(av)
      const bn = typeof bv === 'number' ? bv : Number(bv)
      const cmp = Number.isFinite(an) && Number.isFinite(bn) ? an - bn : str(av).localeCompare(str(bv), 'zh-CN')
      return sort.dir === 'asc' ? cmp : -cmp
    })
    return copy
  }, [rawRows, sort])

  const caption = rStr(props.caption, scope)
  if (columns.length === 0) return null

  return (
    <div className="min-w-0 overflow-x-auto rounded-lg border border-border/60 bg-card/60" data-testid="gen-ui-table">
      {caption ? <div className="border-b border-border/40 px-3 py-1.5 text-[11px] font-medium text-muted-foreground">{caption}</div> : null}
      <table className="w-full border-collapse text-left text-[11px]">
        <thead>
          <tr className="border-b border-border/50 bg-muted/40">
            {columns.map((col) => (
              <th key={col.key} className={cn('px-2.5 py-1.5 font-semibold text-foreground/90', col.align === 'right' ? 'text-right' : 'text-left')}>
                {sortable ? (
                  <button
                    type="button"
                    onClick={() =>
                      setSort((prev) =>
                        prev?.key === col.key ? { key: col.key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key: col.key, dir: 'asc' },
                      )
                    }
                    className={cn('inline-flex items-center gap-1 hover:text-primary cursor-pointer', col.align === 'right' ? 'flex-row-reverse' : '')}
                  >
                    <span>{col.label}</span>
                    <ArrowUpDown className="size-2.5 opacity-60" />
                  </button>
                ) : (
                  col.label
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sortedRows.map((row, ri) => (
            <tr key={ri} className="border-b border-border/30 last:border-b-0 hover:bg-muted/25">
              {columns.map((col) => (
                <td key={col.key} className={cn('px-2.5 py-1.5 text-foreground/85', col.align === 'right' ? 'text-right font-mono' : '')}>
                  {str(row[col.key], '—')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ChartComp({ props, runtime }: GenUiComponentProps) {
  const scope = runtime.resolvedState
  const rawData = Array.isArray(props.data) ? (props.data as Array<Record<string, unknown>>) : []
  const data = useMemo(
    () =>
      rawData.map((row) => {
        if (!row || typeof row !== 'object') return row
        let changed = false
        const out: Record<string, unknown> = { ...row }
        for (const [k, v] of Object.entries(row)) {
          if (typeof v === 'string' && v.includes('{{')) {
            out[k] = resolveGenUiValue(v, scope)
            changed = true
          }
        }
        return changed ? out : row
      }),
    [rawData, scope],
  )
  const series = Array.isArray(props.series) ? (props.series as GenUiChartSeries[]) : undefined
  const thresholdKey = typeof props.thresholdKey === 'string' ? props.thresholdKey.trim() : ''
  const rawThreshold = thresholdKey && thresholdKey in scope ? scope[thresholdKey] : resolveGenUiValue(props.threshold, scope)
  const thresholdNum = num(rawThreshold, Number.NaN)
  const threshold = Number.isFinite(thresholdNum) ? thresholdNum : undefined
  const thresholdLabel = rStr(props.thresholdLabel, scope) || undefined

  return (
    <GenUiChart
      chartType={str(props.chartType ?? props.kind, 'bar')}
      title={rStr(props.title, scope) || undefined}
      data={data}
      xKey={str(props.xKey) || undefined}
      series={series}
      threshold={threshold}
      thresholdLabel={thresholdLabel}
      height={typeof props.height === 'number' ? props.height : undefined}
    />
  )
}

function TimelineComp({ props }: GenUiComponentProps) {
  const items = Array.isArray(props.items) ? (props.items as Array<Record<string, unknown>>) : []
  if (items.length === 0) return null
  return (
    <ol className="relative space-y-2.5 border-l border-border/60 pl-4" data-testid="gen-ui-timeline">
      {items.map((item, idx) => {
        const status = str(item.status, 'pending')
        const dotCls =
          status === 'done'
            ? 'border-emerald-500 bg-emerald-500'
            : status === 'active'
              ? 'border-primary bg-primary ring-2 ring-primary/25'
              : 'border-border bg-background'
        return (
          <li key={idx} className="relative space-y-0.5">
            <span className={cn('absolute -left-[21px] top-1 size-2.5 rounded-full border-2', dotCls)} />
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-xs font-medium text-foreground">{str(item.title)}</span>
              {item.time ? <span className="font-mono text-[10px] text-muted-foreground">{str(item.time)}</span> : null}
            </div>
            {item.subtitle ? <p className="text-[11px] font-medium text-muted-foreground">{str(item.subtitle)}</p> : null}
            {item.description ? <p className="text-[11px] leading-relaxed text-muted-foreground/90">{str(item.description)}</p> : null}
          </li>
        )
      })}
    </ol>
  )
}

function CodeBlockComp({ props }: GenUiComponentProps) {
  const code = str(props.code)
  const language = str(props.language)
  const title = str(props.title)
  const [copied, setCopied] = useState(false)
  const copy = () => {
    void navigator.clipboard?.writeText(code).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    }).catch(() => {})
  }
  return (
    <div className="min-w-0 overflow-hidden rounded-lg border border-border/60 bg-muted/30">
      <div className="flex items-center justify-between border-b border-border/40 px-2.5 py-1 text-[10px] text-muted-foreground">
        <span className="truncate font-mono">{title || language || 'code'}</span>
        <button type="button" onClick={copy} className="inline-flex items-center gap-1 hover:text-foreground cursor-pointer">
          {copied ? <Check className="size-3 text-emerald-500" /> : <Copy className="size-3" />}
          <span>{copied ? '已复制' : '复制'}</span>
        </button>
      </div>
      <pre className="max-h-64 overflow-auto p-2.5 font-mono text-[11px] leading-relaxed text-foreground/90">{code}</pre>
    </div>
  )
}

// ── Interactive Controls ──

function SelectComp({ id: elId, props, runtime }: GenUiComponentProps) {
  const fieldId = str(props.id, elId)
  const label = str(props.label)
  const multi = props.multi === true
  const rawOptions = Array.isArray(props.options) ? props.options : []
  const options = rawOptions.map((o) => {
    if (typeof o === 'string') return { value: o, label: o, description: undefined }
    const row = (o ?? {}) as Record<string, unknown>
    return { value: str(row.value), label: str(row.label ?? row.value), description: str(row.description) || undefined }
  })
  const cur = runtime.state[fieldId]
  const isActive = (v: string) => (multi ? (Array.isArray(cur) ? cur.includes(v) : false) : cur === v)

  const toggle = (v: string) => {
    if (multi) {
      const list = Array.isArray(cur) ? (cur as string[]) : []
      runtime.setField(fieldId, list.includes(v) ? list.filter((item) => item !== v) : [...list, v])
    } else {
      runtime.setField(fieldId, v)
    }
  }

  return (
    <div className="min-w-0 space-y-1.5" role={multi ? 'group' : 'radiogroup'} aria-label={label || fieldId}>
      {label ? <p className="text-[11px] font-medium text-foreground/90">{label}</p> : null}
      <div className="flex flex-wrap gap-1.5">
        {options.map((opt) => {
          const active = isActive(opt.value)
          return (
            <button
              key={opt.value}
              type="button"
              role={multi ? undefined : 'radio'}
              aria-checked={multi ? undefined : active}
              aria-pressed={multi ? active : undefined}
              title={opt.description ?? opt.label}
              onClick={() => toggle(opt.value)}
              className={cn(
                'inline-flex min-h-7 max-w-full cursor-pointer items-center truncate rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-all active:scale-[0.98] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                active
                  ? 'border-primary/60 bg-primary/12 text-primary'
                  : 'border-border/60 bg-background/80 text-muted-foreground hover:border-border hover:text-foreground',
              )}
            >
              {opt.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function SliderComp({ id: elId, props, runtime }: GenUiComponentProps) {
  const fieldId = str(props.id, elId)
  const label = str(props.label)
  const min = num(props.min, 0)
  const max = num(props.max, 100)
  const step = num(props.step, 1)
  const unit = str(props.unit)
  const val = num(runtime.state[fieldId], num(props.defaultValue, min))
  return (
    <div className="min-w-0 space-y-1">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="font-medium text-foreground/90">{label || fieldId}</span>
        <span className="font-mono text-primary">{val}{unit}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={val}
        onChange={(e) => runtime.setField(fieldId, Number(e.target.value))}
        className="h-1.5 w-full cursor-pointer accent-primary"
      />
    </div>
  )
}

function InputComp({ id: elId, props, runtime }: GenUiComponentProps) {
  const fieldId = str(props.id, elId)
  const label = str(props.label)
  const placeholder = str(props.placeholder)
  const multiline = props.multiline === true
  const val = str(runtime.state[fieldId], str(props.defaultValue))
  const baseCls =
    'w-full rounded-lg border border-border/70 bg-background px-2.5 py-1.5 text-xs text-foreground outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-primary'
  return (
    <div className="min-w-0 space-y-1">
      {label ? <label className="block text-[11px] font-medium text-foreground/90">{label}</label> : null}
      {multiline ? (
        <textarea
          rows={3}
          value={val}
          placeholder={placeholder}
          onChange={(e) => runtime.setField(fieldId, e.target.value)}
          className={baseCls}
        />
      ) : (
        <input
          type="text"
          value={val}
          placeholder={placeholder}
          onChange={(e) => runtime.setField(fieldId, e.target.value)}
          className={baseCls}
        />
      )}
    </div>
  )
}

function ChecklistComp({ id: elId, props, runtime }: GenUiComponentProps) {
  const fieldId = str(props.id, elId)
  const label = str(props.label)
  const rawItems = Array.isArray(props.items) ? props.items : []
  const items = rawItems.map((it, idx) => {
    if (typeof it === 'string') return { id: String(idx), label: it, note: '' }
    const row = (it ?? {}) as Record<string, unknown>
    return { id: str(row.id ?? row.label, String(idx)), label: str(row.label), note: str(row.note) }
  })
  const checked = Array.isArray(runtime.state[fieldId]) ? (runtime.state[fieldId] as string[]) : []
  const toggle = (itemId: string) => {
    const next = checked.includes(itemId) ? checked.filter((x) => x !== itemId) : [...checked, itemId]
    runtime.setField(fieldId, next)
  }
  const useStrike = props.strikethrough === true
  return (
    <div className="min-w-0 space-y-1.5" data-testid="gen-ui-checklist">
      {label ? (
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-medium text-foreground/90">{label}</span>
          <span className="font-mono text-[10px] text-muted-foreground">{checked.length}/{items.length}</span>
        </div>
      ) : null}
      <div className="space-y-1">
        {items.map((item) => {
          const isChecked = checked.includes(item.id)
          return (
            <label
              key={item.id}
              className={cn(
                'flex cursor-pointer items-start gap-2 rounded-md px-1.5 py-1 text-xs transition-colors',
                isChecked && !useStrike ? 'bg-primary/8 ring-1 ring-primary/25' : 'hover:bg-muted/40',
              )}
            >
              <input
                type="checkbox"
                checked={isChecked}
                onChange={() => toggle(item.id)}
                className="mt-0.5 size-3.5 shrink-0 accent-primary"
              />
              <span className="min-w-0 flex-1">
                <span
                  className={cn(
                    'block transition-colors',
                    isChecked
                      ? useStrike
                        ? 'line-through text-muted-foreground'
                        : 'font-medium text-foreground'
                      : 'text-foreground/90',
                  )}
                >
                  {item.label}
                </span>
                {item.note ? <span className="block text-[10px] text-muted-foreground">{item.note}</span> : null}
              </span>
            </label>
          )
        })}
      </div>
    </div>
  )
}

function ButtonComp({ id, props, runtime }: GenUiComponentProps) {
  const label = str(props.label, '确认')
  const action = str(props.action, 'submit').trim() || 'submit'
  const isLocalAction =
    action === 'copy' ||
    action === 'reset' ||
    action === 'setState' ||
    action === 'set-state' ||
    action === 'preset'
  const isSubmitAction = action === 'submit' || (!isLocalAction && !runtime.triggerAction)
  const variantRaw = str(props.variant, isSubmitAction ? 'primary' : 'outline')
  const variant =
    variantRaw === 'primary'
      ? 'default'
      : variantRaw === 'secondary'
        ? 'secondary'
        : variantRaw === 'ghost'
          ? 'ghost'
          : 'outline'
  const payload = typeof props.payload === 'object' && props.payload !== null ? (props.payload as Record<string, unknown>) : undefined
  const [feedback, setFeedback] = useState<string | null>(null)
  const feedbackTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current)
      }
    }
  }, [])

  const flashFeedback = (text: string, ms = 1200) => {
    setFeedback(text)
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current)
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      feedbackTimerRef.current = null
      setFeedback(null)
    }, ms)
  }

  const handleClick = () => {
    if (action === 'copy') {
      const text = str(props.text ?? payload?.text ?? JSON.stringify(runtime.state, null, 2))
      void navigator.clipboard?.writeText(text).then(() => {
        flashFeedback('已复制', 1500)
      }).catch(() => {})
      return
    }
    if (action === 'reset') {
      runtime.resetState()
      flashFeedback('已重置')
      return
    }
    if (action === 'setState' || action === 'set-state' || action === 'preset') {
      if (payload) {
        runtime.patchState(payload)
        flashFeedback('已应用')
      }
      return
    }
    if (action === 'submit') {
      runtime.submit(payload, label, id)
      return
    }
    if (runtime.triggerAction) {
      runtime.triggerAction(action, payload)
      flashFeedback('已触发')
      return
    }
    // 未显式注入 triggerAction 时，回退为结构化提交，避免模型生成的自定义 action 按钮出现无响应死按钮。
    runtime.submit({ action, ...(payload ?? {}) }, label, id)
  }

  const isThisSubmitting = isSubmitAction && runtime.submitting && runtime.submittingButtonId === id
  const isThisSubmitted = isSubmitAction && !runtime.submitting && runtime.submittedButtonId === id
  const titleText =
    isSubmitAction && runtime.prompting
      ? '助手回复中，请稍候'
      : isSubmitAction && runtime.disabled && !runtime.submitting
        ? '当前视图仅展示'
        : label

  return (
    <Button
      type="button"
      size="sm"
      variant={variant}
      disabled={isSubmitAction && runtime.disabled}
      aria-busy={isThisSubmitting || undefined}
      data-testid="gen-ui-button"
      data-action={action}
      title={titleText}
      onClick={handleClick}
      className="h-7 gap-1 px-2.5 text-[11px]"
    >
      {isThisSubmitting ? (
        <Loader2 className="size-3 animate-spin motion-reduce:animate-none" />
      ) : isThisSubmitted || feedback ? (
        <Check className="size-3 text-emerald-500" />
      ) : isSubmitAction ? (
        <Send className="size-3" />
      ) : action === 'copy' ? (
        <Copy className="size-3" />
      ) : action === 'reset' ? (
        <RotateCcw className="size-3" />
      ) : null}
      <span>{isThisSubmitting ? '发送中…' : isThisSubmitted ? '已提交' : feedback ?? label}</span>
    </Button>
  )
}

export const DEFAULT_GEN_UI_CATALOG: GenUiCatalog = {
  Stack: StackComp,
  Grid: GridComp,
  Card: CardComp,
  Tabs: TabsComp,
  Accordion: AccordionComp,
  Stepper: StepperComp,
  Separator: SeparatorComp,
  Text: TextComp,
  Badge: BadgeComp,
  Callout: CalloutComp,
  Progress: ProgressComp,
  Metric: MetricComp,
  KeyValue: KeyValueComp,
  FlipCard: FlipCardComp,
  Table: TableComp,
  Chart: ChartComp,
  Diagram: DiagramComp,
  Timeline: TimelineComp,
  CodeBlock: CodeBlockComp,
  Select: SelectComp,
  Switch: SwitchComp,
  Slider: SliderComp,
  Input: InputComp,
  Checklist: ChecklistComp,
  Button: ButtonComp,
}
