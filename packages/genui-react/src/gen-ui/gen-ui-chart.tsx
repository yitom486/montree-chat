import { useMemo, useState } from 'react'
import { cn } from '../primitives/cn.js'
import { GenUiExtraChart } from './gen-ui-chart-extra.js'

export interface GenUiChartSeries {
  key: string
  label?: string
  color?: string
}

export interface GenUiChartProps {
  chartType?: string
  title?: string
  data: Array<Record<string, unknown>>
  xKey?: string
  yKey?: string
  sizeKey?: string
  series?: GenUiChartSeries[]
  value?: number
  min?: number
  max?: number
  unit?: string
  threshold?: number
  thresholdLabel?: string
  height?: number
  className?: string
}

const DEFAULT_PALETTE = [
  'var(--chart-1, #2563eb)',
  'var(--chart-2, #10b981)',
  'var(--chart-3, #f59e0b)',
  'var(--chart-4, #8b5cf6)',
  'var(--chart-5, #ef4444)',
]

function formatNum(value: number): string {
  if (!Number.isFinite(value)) return '0'
  const abs = Math.abs(value)
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
  if (abs >= 10_000) return `${(value / 1_000).toFixed(1)}k`
  if (Number.isInteger(value)) return String(value)
  return value.toFixed(2).replace(/\.?0+$/, '')
}

function asNumber(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string') {
    const n = Number(value.replace(/[,%\s]/g, ''))
    if (Number.isFinite(n)) return n
  }
  return 0
}

function inferKeys(data: Array<Record<string, unknown>>, xKey?: string, series?: GenUiChartSeries[]) {
  const first = data[0] ?? {}
  const keys = Object.keys(first)
  const resolvedX =
    xKey && keys.includes(xKey)
      ? xKey
      : keys.find((k) => typeof first[k] === 'string') ?? keys[0] ?? 'label'
  const resolvedSeries: GenUiChartSeries[] =
    series && series.length > 0
      ? series
      : keys
          .filter((k) => k !== resolvedX && (typeof first[k] === 'number' || !Number.isNaN(Number(first[k]))))
          .slice(0, 5)
          .map((k) => ({ key: k, label: k }))
  return { xKey: resolvedX, series: resolvedSeries }
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) }
}

function describeArc(cx: number, cy: number, rOuter: number, rInner: number, startAngle: number, endAngle: number) {
  const clampedEnd = endAngle - startAngle >= 359.99 ? startAngle + 359.99 : endAngle
  const outerStart = polarToCartesian(cx, cy, rOuter, clampedEnd)
  const outerEnd = polarToCartesian(cx, cy, rOuter, startAngle)
  const largeArc = clampedEnd - startAngle > 180 ? 1 : 0
  if (rInner <= 0) {
    return `M ${cx} ${cy} L ${outerEnd.x} ${outerEnd.y} A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${outerStart.x} ${outerStart.y} Z`
  }
  const innerStart = polarToCartesian(cx, cy, rInner, clampedEnd)
  const innerEnd = polarToCartesian(cx, cy, rInner, startAngle)
  return [
    `M ${outerEnd.x} ${outerEnd.y}`,
    `A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${outerStart.x} ${outerStart.y}`,
    `L ${innerStart.x} ${innerStart.y}`,
    `A ${rInner} ${rInner} 0 ${largeArc} 0 ${innerEnd.x} ${innerEnd.y}`,
    'Z',
  ].join(' ')
}

const EXTRA_CHART_KINDS = new Set([
  'stackedbar',
  'horizontalbar',
  'radar',
  'scatter',
  'heatmap',
  'funnel',
  'gauge',
  'waterfall',
  'treemap',
])

/**
 * 零外部重依赖、原生主题变量驱动的交互式 SVG 图表（支持 14 种主流图表）。
 * 同步渲染、无 ResizeObserver 零高陷阱，适配全部浅色/深色主题。
 */
export function GenUiChart({
  chartType = 'bar',
  title,
  data,
  xKey: xKeyProp,
  yKey,
  sizeKey,
  series: seriesProp,
  value,
  min,
  max,
  unit,
  threshold,
  thresholdLabel,
  height: heightProp,
  className,
}: GenUiChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)
  const kind = (chartType || 'bar').toLowerCase().replace(/[\s_-]/g, '')
  const safeData = useMemo(() => (Array.isArray(data) ? data.slice(0, 40) : []), [data])
  const { xKey, series } = useMemo(() => inferKeys(safeData, xKeyProp, seriesProp), [safeData, xKeyProp, seriesProp])

  const height = Math.min(360, Math.max(150, typeof heightProp === 'number' && Number.isFinite(heightProp) ? heightProp : 210))

  const hasGaugeDirectValue = kind === 'gauge' && typeof value === 'number' && Number.isFinite(value)
  const canRenderExtra = EXTRA_CHART_KINDS.has(kind) && (hasGaugeDirectValue || (safeData.length > 0 && (series.length > 0 || kind === 'scatter')))

  if (canRenderExtra) {
    return (
      <GenUiExtraChart
        kind={kind}
        title={title}
        data={safeData}
        xKey={xKey}
        yKey={yKey}
        sizeKey={sizeKey}
        series={series}
        value={value}
        min={min}
        max={max}
        unit={unit}
        threshold={threshold}
        thresholdLabel={thresholdLabel}
        height={height}
        palette={DEFAULT_PALETTE}
        formatNum={formatNum}
        asNumber={asNumber}
        className={className}
      />
    )
  }

  if (safeData.length === 0 || series.length === 0) {
    return (
      <div className={cn('rounded-lg border border-border/50 bg-muted/20 px-3 py-4 text-center text-[11px] text-muted-foreground', className)}>
        {title ? <p className="mb-1 font-medium text-foreground">{title}</p> : null}
        暂无可绘制的数据点
      </div>
    )
  }

  // ── Pie / Donut ──
  if (kind === 'pie' || kind === 'donut') {
    const primaryKey = series[0]!.key
    const slices = safeData.map((row, idx) => ({
      label: String(row[xKey] ?? `#${idx + 1}`),
      value: Math.max(0, asNumber(row[primaryKey])),
      color: (typeof row.color === 'string' && row.color) || DEFAULT_PALETTE[idx % DEFAULT_PALETTE.length]!,
    }))
    const total = slices.reduce((sum, s) => sum + s.value, 0) || 1
    let cursor = 0
    const arcs = slices.map((slice, idx) => {
      const start = cursor
      const sweep = (slice.value / total) * 360
      cursor += sweep
      return { ...slice, idx, start, end: cursor, pct: ((slice.value / total) * 100).toFixed(1) }
    })
    const active = hoverIdx != null ? arcs[hoverIdx] : null

    return (
      <div className={cn('rounded-lg border border-border/50 bg-card/60 p-3', className)} data-testid="gen-ui-chart" data-chart-type={kind}>
        {title ? <p className="mb-2 text-xs font-semibold text-foreground">{title}</p> : null}
        <div className="flex flex-wrap items-center gap-4">
          <svg viewBox="0 0 180 180" className="h-40 w-40 shrink-0 select-none" role="img" aria-label={title ?? '饼图'}>
            {arcs.map((arc) => (
              <path
                key={`${arc.label}-${arc.idx}`}
                d={describeArc(90, 90, hoverIdx === arc.idx ? 78 : 74, kind === 'donut' ? 42 : 0, arc.start, arc.end)}
                fill={arc.color}
                className="cursor-pointer transition-all duration-150"
                opacity={hoverIdx == null || hoverIdx === arc.idx ? 0.92 : 0.45}
                onMouseEnter={() => setHoverIdx(arc.idx)}
                onMouseLeave={() => setHoverIdx(null)}
              />
            ))}
            {kind === 'donut' ? (
              <g textAnchor="middle">
                <text x="90" y="86" className="fill-foreground text-[13px] font-semibold">
                  {active ? `${active.pct}%` : formatNum(total)}
                </text>
                <text x="90" y="102" className="fill-muted-foreground text-[9px]">
                  {active ? active.label.slice(0, 10) : '总计'}
                </text>
              </g>
            ) : null}
          </svg>
          <ul className="min-w-[140px] flex-1 space-y-1.5 text-[11px]">
            {arcs.map((arc) => (
              <li
                key={`${arc.label}-${arc.idx}`}
                onMouseEnter={() => setHoverIdx(arc.idx)}
                onMouseLeave={() => setHoverIdx(null)}
                className={cn(
                  'flex items-center justify-between gap-2 rounded px-1.5 py-0.5 transition-colors',
                  hoverIdx === arc.idx ? 'bg-muted/70' : '',
                )}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="size-2.5 shrink-0 rounded-xs" style={{ backgroundColor: arc.color }} />
                  <span className="truncate text-foreground/90">{arc.label}</span>
                </span>
                <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                  {formatNum(arc.value)} ({arc.pct}%)
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    )
  }

  // ── Bar / Line / Area ──
  const vbWidth = 360
  const vbHeight = height
  const padLeft = 38
  const padRight = 14
  const padTop = 16
  const padBottom = 28
  const plotW = vbWidth - padLeft - padRight
  const plotH = vbHeight - padTop - padBottom

  const hasThreshold = typeof threshold === 'number' && Number.isFinite(threshold)
  let maxVal = 0
  let minVal = 0
  for (const row of safeData) {
    for (const s of series) {
      const v = asNumber(row[s.key])
      if (v > maxVal) maxVal = v
      if (v < minVal) minVal = v
    }
  }
  if (hasThreshold) {
    if (threshold > maxVal) maxVal = threshold
    if (threshold < minVal) minVal = threshold
  }
  if (maxVal === minVal) maxVal = minVal + 1
  const span = maxVal - minVal
  const yOf = (v: number) => padTop + plotH - ((v - minVal) / span) * plotH
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => minVal + span * t)
  const stepX = plotW / Math.max(1, safeData.length)
  const xCenter = (idx: number) =>
    kind === 'bar'
      ? padLeft + idx * stepX + stepX / 2
      : safeData.length === 1
        ? padLeft + plotW / 2
        : padLeft + (idx / (safeData.length - 1)) * plotW

  const activeRow = hoverIdx != null ? safeData[hoverIdx] : null

  return (
    <div className={cn('rounded-lg border border-border/50 bg-card/60 p-3', className)} data-testid="gen-ui-chart" data-chart-type={kind}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        {title ? <p className="text-xs font-semibold text-foreground">{title}</p> : <span />}
        <div className="flex flex-wrap items-center gap-2.5 text-[10px] text-muted-foreground">
          {series.map((s, si) => (
            <span key={s.key} className="inline-flex items-center gap-1">
              <span
                className="size-2 rounded-full"
                style={{ backgroundColor: s.color || DEFAULT_PALETTE[si % DEFAULT_PALETTE.length] }}
              />
              <span>{s.label || s.key}</span>
            </span>
          ))}
        </div>
      </div>

      <div className="relative min-w-0">
        <svg viewBox={`0 0 ${vbWidth} ${vbHeight}`} className="w-full overflow-visible select-none" role="img" aria-label={title ?? '图表'}>
          {/* 水平参考网格 */}
          {ticks.map((t, i) => {
            const y = yOf(t)
            return (
              <g key={i}>
                <line x1={padLeft} y1={y} x2={vbWidth - padRight} y2={y} stroke="currentColor" strokeOpacity={0.1} strokeDasharray={i === 0 ? undefined : '2 3'} />
                <text x={padLeft - 5} y={y + 3.5} textAnchor="end" className="fill-muted-foreground text-[10.5px] font-mono">
                  {formatNum(t)}
                </text>
              </g>
            )
          })}

          {/* Bar 模式 */}
          {kind === 'bar' ? (
            safeData.map((row, di) => {
              const groupW = Math.max(8, stepX * 0.72)
              const barW = Math.max(3, groupW / series.length - 2)
              const baseZeroY = yOf(Math.max(0, minVal))
              return (
                <g
                  key={di}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoverIdx(di)}
                  onMouseLeave={() => setHoverIdx(null)}
                >
                  <rect
                    x={padLeft + di * stepX}
                    y={padTop}
                    width={stepX}
                    height={plotH}
                    fill="currentColor"
                    fillOpacity={hoverIdx === di ? 0.05 : 0}
                  />
                  {series.map((s, si) => {
                    const val = asNumber(row[s.key])
                    const y = yOf(val)
                    const h = Math.max(1, Math.abs(baseZeroY - y))
                    const x = padLeft + di * stepX + (stepX - groupW) / 2 + si * (barW + 2)
                    const exceeded = hasThreshold && val > threshold
                    return (
                      <rect
                        key={s.key}
                        x={x}
                        y={Math.min(y, baseZeroY)}
                        width={barW}
                        height={h}
                        rx={2.5}
                        fill={s.color || DEFAULT_PALETTE[si % DEFAULT_PALETTE.length]}
                        fillOpacity={hoverIdx == null || hoverIdx === di ? 0.9 : 0.45}
                        stroke={exceeded ? 'var(--destructive, #ef4444)' : undefined}
                        strokeWidth={exceeded ? 1.25 : undefined}
                        className="transition-all duration-150"
                      />
                    )
                  })}
                </g>
              )
            })
          ) : (
            /* Line / Area 模式 */
            <>
              {series.map((s, si) => {
                const color = s.color || DEFAULT_PALETTE[si % DEFAULT_PALETTE.length]!
                const pts = safeData.map((row, di) => `${xCenter(di)},${yOf(asNumber(row[s.key]))}`)
                const linePath = `M ${pts.join(' L ')}`
                const areaPath = `${linePath} L ${xCenter(safeData.length - 1)},${padTop + plotH} L ${xCenter(0)},${padTop + plotH} Z`
                return (
                  <g key={s.key}>
                    {kind === 'area' ? <path d={areaPath} fill={color} fillOpacity={0.14} /> : null}
                    <path d={linePath} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                    {safeData.map((row, di) => (
                      <circle
                        key={di}
                        cx={xCenter(di)}
                        cy={yOf(asNumber(row[s.key]))}
                        r={hoverIdx === di ? 4 : 2.5}
                        fill={color}
                        className="cursor-pointer transition-all"
                        onMouseEnter={() => setHoverIdx(di)}
                        onMouseLeave={() => setHoverIdx(null)}
                      />
                    ))}
                  </g>
                )
              })}
              {/* 悬停列热区 */}
              {safeData.map((_, di) => (
                <rect
                  key={`hit-${di}`}
                  x={Math.max(padLeft, xCenter(di) - stepX / 2)}
                  y={padTop}
                  width={Math.max(12, stepX)}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHoverIdx(di)}
                  onMouseLeave={() => setHoverIdx(null)}
                />
              ))}
            </>
          )}

          {/* 实时阈值参考线 */}
          {hasThreshold ? (
            <g data-testid="gen-ui-chart-threshold">
              <line
                x1={padLeft}
                y1={yOf(threshold)}
                x2={vbWidth - padRight}
                y2={yOf(threshold)}
                stroke="var(--destructive, #ef4444)"
                strokeWidth={1.5}
                strokeDasharray="4 3"
                strokeOpacity={0.85}
              />
              <text
                x={vbWidth - padRight - 2}
                y={Math.max(padTop + 9, yOf(threshold) - 4)}
                textAnchor="end"
                className="fill-destructive text-[10px] font-mono font-semibold"
              >
                {thresholdLabel ?? `阈值 ${formatNum(threshold)}`}
              </text>
            </g>
          ) : null}

          {/* X 轴标签（多点自动抽稀防重叠） */}
          {safeData.map((row, di) => {
            const stride = Math.max(1, Math.ceil(safeData.length / 7))
            if (di % stride !== 0 && di !== safeData.length - 1) return null
            const label = String(row[xKey] ?? '')
            return (
              <text
                key={`x-${di}`}
                x={xCenter(di)}
                y={vbHeight - 8}
                textAnchor="middle"
                className="fill-muted-foreground text-[11px]"
              >
                {label.length > 8 ? `${label.slice(0, 7)}…` : label}
              </text>
            )
          })}
        </svg>

        {/* 悬停数值条 */}
        {activeRow ? (
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 rounded-md bg-muted/50 px-2 py-1 text-[10px]">
            <span className="font-semibold text-foreground">{String(activeRow[xKey] ?? '')}</span>
            {series.map((s, si) => (
              <span key={s.key} className="inline-flex items-center gap-1 text-muted-foreground">
                <span className="size-1.5 rounded-full" style={{ backgroundColor: s.color || DEFAULT_PALETTE[si % DEFAULT_PALETTE.length] }} />
                <span>{s.label || s.key}:</span>
                <span className="font-mono font-medium text-foreground">{formatNum(asNumber(activeRow[s.key]))}</span>
              </span>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  )
}
