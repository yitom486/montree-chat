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
  Info,
  Minus,
  Send,
} from 'lucide-react'
import { Button } from '../button.js'
import { cn } from '../cn.js'
import { GenUiChart, type GenUiChartSeries } from './gen-ui-chart.js'
import type { GenUiCatalog, GenUiComponentProps } from './gen-ui-types.js'

function str(v: unknown, fallback = ''): string {
  if (typeof v === 'string') return v
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  return fallback
}

function num(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback
}

function gapClass(gap: unknown): string {
  if (gap === 'sm') return 'gap-1.5'
  if (gap === 'lg') return 'gap-4'
  return 'gap-2.5'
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
      ? 'grid-cols-1 @sm:grid-cols-2 @lg:grid-cols-4'
      : cols === 3
        ? 'grid-cols-1 @sm:grid-cols-3'
        : cols === 1
          ? 'grid-cols-1'
          : 'grid-cols-1 @sm:grid-cols-2'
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

function TabsComp({ props, childNodes }: GenUiComponentProps) {
  const rawTabs = Array.isArray(props.tabs) ? props.tabs : []
  const tabs = rawTabs.map((item, idx) => {
    if (typeof item === 'string') return { id: String(idx), label: item }
    const row = (item ?? {}) as Record<string, unknown>
    return { id: str(row.id, String(idx)), label: str(row.label, `标签 ${idx + 1}`) }
  })
  const [activeIdx, setActiveIdx] = useState(0)
  const safeIdx = activeIdx < tabs.length ? activeIdx : 0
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
              onClick={() => setActiveIdx(idx)}
              className={cn(
                'rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer',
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

function TextComp({ props }: GenUiComponentProps) {
  const content = str(props.content ?? props.text)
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
      {content}
    </p>
  )
}

function BadgeComp({ props }: GenUiComponentProps) {
  const label = str(props.label ?? props.text)
  const tone = str(props.tone, 'neutral')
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

function CalloutComp({ props, children }: GenUiComponentProps) {
  const title = str(props.title)
  const content = str(props.content ?? props.text)
  const tone = str(props.tone, 'info')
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

function ProgressComp({ props }: GenUiComponentProps) {
  const label = str(props.label)
  const value = num(props.value, 0)
  const max = Math.max(1, num(props.max, 100))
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

function MetricComp({ props }: GenUiComponentProps) {
  const label = str(props.label)
  const value = str(props.value)
  const delta = str(props.delta ?? props.change)
  const hint = str(props.hint)
  const trend = str(props.trend, 'neutral')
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

function TableComp({ props }: GenUiComponentProps) {
  const rawCols = Array.isArray(props.columns) ? props.columns : []
  const rawRows = Array.isArray(props.rows) ? (props.rows as Array<Record<string, unknown>>) : []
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

  const caption = str(props.caption)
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

function ChartComp({ props }: GenUiComponentProps) {
  const data = Array.isArray(props.data) ? (props.data as Array<Record<string, unknown>>) : []
  const series = Array.isArray(props.series) ? (props.series as GenUiChartSeries[]) : undefined
  return (
    <GenUiChart
      chartType={str(props.chartType ?? props.kind, 'bar')}
      title={str(props.title) || undefined}
      data={data}
      xKey={str(props.xKey) || undefined}
      series={series}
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
                'inline-flex min-h-7 max-w-full cursor-pointer items-center truncate rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors',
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
              className="flex cursor-pointer items-start gap-2 rounded-md px-1.5 py-1 text-xs hover:bg-muted/40"
            >
              <input
                type="checkbox"
                checked={isChecked}
                onChange={() => toggle(item.id)}
                className="mt-0.5 size-3.5 shrink-0 accent-primary"
              />
              <span className="min-w-0 flex-1">
                <span className={cn('block text-foreground/90', isChecked ? 'line-through text-muted-foreground' : '')}>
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

function ButtonComp({ props, runtime }: GenUiComponentProps) {
  const label = str(props.label, '确认')
  const action = str(props.action, 'submit')
  const variantRaw = str(props.variant, action === 'submit' ? 'primary' : 'outline')
  const variant =
    variantRaw === 'primary'
      ? 'default'
      : variantRaw === 'secondary'
        ? 'secondary'
        : variantRaw === 'ghost'
          ? 'ghost'
          : 'outline'
  const payload = typeof props.payload === 'object' && props.payload !== null ? (props.payload as Record<string, unknown>) : undefined
  const [copied, setCopied] = useState(false)

  const handleClick = () => {
    if (action === 'copy') {
      const text = str(props.text ?? payload?.text ?? JSON.stringify(runtime.state, null, 2))
      void navigator.clipboard?.writeText(text).then(() => {
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      }).catch(() => {})
      return
    }
    if (action === 'submit') {
      runtime.submit(payload, label)
      return
    }
    runtime.triggerAction?.(action, payload)
  }

  return (
    <Button
      type="button"
      size="sm"
      variant={variant}
      disabled={action === 'submit' && runtime.disabled}
      onClick={handleClick}
      className="h-7 gap-1 px-2.5 text-[11px]"
    >
      {action === 'submit' ? <Send className="size-3" /> : action === 'copy' ? (copied ? <Check className="size-3 text-emerald-500" /> : <Copy className="size-3" />) : null}
      <span>{action === 'copy' && copied ? '已复制' : label}</span>
    </Button>
  )
}

export const DEFAULT_GEN_UI_CATALOG: GenUiCatalog = {
  Stack: StackComp,
  Grid: GridComp,
  Card: CardComp,
  Tabs: TabsComp,
  Separator: SeparatorComp,
  Text: TextComp,
  Badge: BadgeComp,
  Callout: CalloutComp,
  Progress: ProgressComp,
  Metric: MetricComp,
  Table: TableComp,
  Chart: ChartComp,
  Timeline: TimelineComp,
  CodeBlock: CodeBlockComp,
  Select: SelectComp,
  Slider: SliderComp,
  Input: InputComp,
  Checklist: ChecklistComp,
  Button: ButtonComp,
}
