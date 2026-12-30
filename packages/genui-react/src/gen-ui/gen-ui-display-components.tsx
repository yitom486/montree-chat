import { useMemo, useState } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpDown,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  GitCommit,
  Info,
  Minus,
  RefreshCw,
} from 'lucide-react'
import { cn } from '../primitives/cn.js'
import { GenUiChart, type GenUiChartSeries } from './gen-ui-chart.js'
import { resolveGenUiValue } from '@yitom/genui-core/expression'
import { num, rNum, rStr, renderGenUiRichText, renderInlineFormattedText, str } from './gen-ui-helpers.js'
import type { GenUiComponentProps } from './gen-ui-types.js'

export function TextComp({ props, runtime }: GenUiComponentProps) {
  const content = rStr(props.content ?? props.text, runtime.resolvedState)
  const variant = str(props.variant, 'body')
  return (
    <div
      className={cn(
        'space-y-1 break-words [overflow-wrap:anywhere]',
        variant === 'title' ? 'text-sm font-semibold tracking-tight text-foreground' : null,
        variant === 'subtitle' ? 'text-xs font-medium text-foreground/90' : null,
        variant === 'muted' ? 'text-[11px] leading-relaxed text-muted-foreground' : null,
        variant === 'caption' ? 'text-[10px] text-muted-foreground' : null,
        variant === 'body' ? 'text-xs leading-relaxed text-foreground/90' : null,
      )}
    >
      {renderGenUiRichText(content)}
    </div>
  )
}

export function FlipCardComp({ props, runtime }: GenUiComponentProps) {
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
                  {renderInlineFormattedText(tag)}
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
            <div className="my-2 space-y-1 text-xs leading-relaxed">
              {renderGenUiRichText(isBack ? back : front)}
            </div>
            {hint && !isBack ? (
              <p className="text-[10px] text-muted-foreground">{renderInlineFormattedText(hint)}</p>
            ) : (
              <span className="text-[10px] text-muted-foreground/70">{isBack ? '已翻转' : ' '}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}

export function KeyValueComp({ props, runtime }: GenUiComponentProps) {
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
            <p className="mt-0.5 whitespace-pre-wrap break-words text-xs font-medium text-foreground [overflow-wrap:anywhere]">
              {renderInlineFormattedText(val)}
            </p>
            {hint ? <p className="mt-0.5 text-[10px] text-muted-foreground/85">{renderInlineFormattedText(hint)}</p> : null}
          </div>
        )
      })}
    </div>
  )
}

export function DiagramComp({ props, runtime }: GenUiComponentProps) {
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

export function BadgeComp({ props, runtime }: GenUiComponentProps) {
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

export function CalloutComp({ props, children, runtime }: GenUiComponentProps) {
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
        {title ? <p className="font-semibold">{renderInlineFormattedText(title)}</p> : null}
        {content ? <div className="space-y-1 text-[11px] leading-relaxed opacity-90">{renderGenUiRichText(content)}</div> : null}
        {children}
      </div>
    </div>
  )
}

export function ProgressComp({ props, runtime }: GenUiComponentProps) {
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

export function MetricComp({ props, runtime }: GenUiComponentProps) {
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

export function TableComp({ props, runtime }: GenUiComponentProps) {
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
                  {renderInlineFormattedText(str(row[col.key], '—'))}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function ChartComp({ props, runtime }: GenUiComponentProps) {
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
  const valueNum = num(resolveGenUiValue(props.value, scope), Number.NaN)
  const minNum = num(resolveGenUiValue(props.min, scope), Number.NaN)
  const maxNum = num(resolveGenUiValue(props.max, scope), Number.NaN)

  return (
    <GenUiChart
      chartType={str(props.chartType ?? props.kind, 'bar')}
      title={rStr(props.title, scope) || undefined}
      data={data}
      xKey={str(props.xKey) || undefined}
      yKey={str(props.yKey) || undefined}
      sizeKey={str(props.sizeKey) || undefined}
      series={series}
      value={Number.isFinite(valueNum) ? valueNum : undefined}
      min={Number.isFinite(minNum) ? minNum : undefined}
      max={Number.isFinite(maxNum) ? maxNum : undefined}
      unit={rStr(props.unit, scope) || undefined}
      threshold={threshold}
      thresholdLabel={thresholdLabel}
      height={typeof props.height === 'number' ? props.height : undefined}
    />
  )
}

export function TimelineComp({ props }: GenUiComponentProps) {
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
              <span className="text-xs font-medium text-foreground">{renderInlineFormattedText(str(item.title))}</span>
              {item.time ? <span className="font-mono text-[10px] text-muted-foreground">{str(item.time)}</span> : null}
            </div>
            {item.subtitle ? <p className="text-[11px] font-medium text-muted-foreground">{renderInlineFormattedText(str(item.subtitle))}</p> : null}
            {item.description ? <div className="space-y-1 text-[11px] leading-relaxed text-muted-foreground/90">{renderGenUiRichText(str(item.description))}</div> : null}
          </li>
        )
      })}
    </ol>
  )
}

export function CodeBlockComp({ props }: GenUiComponentProps) {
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
