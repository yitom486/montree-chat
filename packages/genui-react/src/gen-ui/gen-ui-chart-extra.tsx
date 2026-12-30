import { useState } from 'react'
import { cn } from '../primitives/cn.js'
import type { GenUiChartSeries } from './gen-ui-chart.js'

export interface ExtraChartRenderProps {
  kind: string
  title?: string
  data: Array<Record<string, unknown>>
  xKey: string
  yKey?: string
  sizeKey?: string
  series: GenUiChartSeries[]
  value?: number
  min?: number
  max?: number
  unit?: string
  threshold?: number
  thresholdLabel?: string
  height: number
  palette: readonly string[]
  formatNum: (value: number) => string
  asNumber: (value: unknown) => number
  className?: string
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n))
}

function truncateLabel(text: string, maxLen: number): string {
  return text.length > maxLen ? `${text.slice(0, Math.max(1, maxLen - 1))}…` : text
}

function polarPoint(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) }
}

function arcSegment(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const start = polarPoint(cx, cy, r, startDeg)
  const end = polarPoint(cx, cy, r, endDeg)
  const large = Math.abs(endDeg - startDeg) > 180 ? 1 : 0
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`
}

interface TreemapRect {
  label: string
  value: number
  pct: string
  color: string
  x: number
  y: number
  w: number
  h: number
  idx: number
}

function layoutTreemap(
  items: Array<{ label: string; value: number; color: string; idx: number }>,
  x: number,
  y: number,
  w: number,
  h: number,
  total: number,
): TreemapRect[] {
  const sorted = items.filter((item) => item.value > 0).sort((a, b) => b.value - a.value)
  const out: TreemapRect[] = []
  let cx = x
  let cy = y
  let cw = w
  let ch = h
  let remaining = sorted.reduce((s, item) => s + item.value, 0) || 1
  let i = 0
  while (i < sorted.length && cw > 1 && ch > 1) {
    const horizontal = cw >= ch
    // 取当前一批（按切片面积尽量接近方形）
    const slice: typeof sorted = []
    let sliceSum = 0
    const targetFrac = sorted.length - i <= 2 ? 1 : 0.45
    while (i < sorted.length) {
      const next = sorted[i]!
      slice.push(next)
      sliceSum += next.value
      i += 1
      if (sliceSum / remaining >= targetFrac || i >= sorted.length) break
    }
    const ratio = sliceSum / remaining
    if (horizontal) {
      const stripW = cw * ratio
      let offsetY = cy
      for (const item of slice) {
        const itemH = sliceSum > 0 ? (item.value / sliceSum) * ch : 0
        out.push({
          ...item,
          pct: ((item.value / total) * 100).toFixed(1),
          x: cx,
          y: offsetY,
          w: stripW,
          h: itemH,
        })
        offsetY += itemH
      }
      cx += stripW
      cw -= stripW
    } else {
      const stripH = ch * ratio
      let offsetX = cx
      for (const item of slice) {
        const itemW = sliceSum > 0 ? (item.value / sliceSum) * cw : 0
        out.push({
          ...item,
          pct: ((item.value / total) * 100).toFixed(1),
          x: offsetX,
          y: cy,
          w: itemW,
          h: stripH,
        })
        offsetX += itemW
      }
      cy += stripH
      ch -= stripH
    }
    remaining = Math.max(0.0001, remaining - sliceSum)
  }
  return out
}

/**
 * 扩展主流零依赖 SVG 图表集合：
 * stackedBar / horizontalBar / radar / scatter / heatmap / funnel / gauge / waterfall / treemap
 */
export function GenUiExtraChart({
  kind,
  title,
  data,
  xKey,
  yKey,
  sizeKey,
  series,
  value,
  min,
  max,
  unit,
  threshold,
  thresholdLabel,
  height,
  palette,
  formatNum,
  asNumber,
  className,
}: ExtraChartRenderProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)
  const [hoverCell, setHoverCell] = useState<{ row: number; col: number } | null>(null)
  const hasThreshold = typeof threshold === 'number' && Number.isFinite(threshold)

  // ── 1. Gauge（仪表盘） ──
  if (kind === 'gauge') {
    const firstRow = data[0] ?? {}
    const primaryKey = series[0]?.key ?? 'value'
    const rawVal = typeof value === 'number' && Number.isFinite(value) ? value : asNumber(firstRow[primaryKey])
    const minV = typeof min === 'number' && Number.isFinite(min) ? min : 0
    const maxV = typeof max === 'number' && Number.isFinite(max) && max > minV ? max : Math.max(100, rawVal || 100)
    const ratio = clamp((rawVal - minV) / (maxV - minV), 0, 1)
    const startDeg = -120
    const sweepDeg = 240
    const endDeg = startDeg + sweepDeg * ratio
    const gaugeColor =
      hasThreshold && rawVal > threshold
        ? 'var(--destructive, #ef4444)'
        : series[0]?.color || palette[0]!
    const labelText =
      (typeof firstRow[xKey] === 'string' && firstRow[xKey]) || series[0]?.label || ''

    return (
      <div className={cn('rounded-lg border border-border/50 bg-card/60 p-3', className)} data-testid="gen-ui-chart" data-chart-type="gauge">
        {title ? <p className="mb-1 text-xs font-semibold text-foreground">{title}</p> : null}
        <div className="flex flex-col items-center">
          <svg viewBox="0 0 220 140" className="h-36 w-full max-w-[240px] select-none" role="img" aria-label={title ?? '仪表盘'}>
            <path
              d={arcSegment(110, 108, 72, startDeg, startDeg + sweepDeg)}
              fill="none"
              stroke="currentColor"
              strokeOpacity={0.14}
              strokeWidth={14}
              strokeLinecap="round"
            />
            {ratio > 0 ? (
              <path
                d={arcSegment(110, 108, 72, startDeg, endDeg)}
                fill="none"
                stroke={gaugeColor}
                strokeWidth={14}
                strokeLinecap="round"
                className="transition-all duration-200"
              />
            ) : null}
            {hasThreshold ? (() => {
              const tRatio = clamp((threshold - minV) / (maxV - minV), 0, 1)
              const tDeg = startDeg + sweepDeg * tRatio
              const p1 = polarPoint(110, 108, 60, tDeg)
              const p2 = polarPoint(110, 108, 84, tDeg)
              return (
                <g data-testid="gen-ui-chart-threshold">
                  <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="var(--destructive, #ef4444)" strokeWidth={2} />
                </g>
              )
            })() : null}
            <text x="110" y="96" textAnchor="middle" className="fill-foreground font-mono text-[22px] font-bold">
              {formatNum(rawVal)}{unit ?? ''}
            </text>
            {labelText ? (
              <text x="110" y="114" textAnchor="middle" className="fill-muted-foreground text-[10px]">
                {truncateLabel(String(labelText), 18)}
              </text>
            ) : null}
            <text x="42" y="132" textAnchor="middle" className="fill-muted-foreground font-mono text-[9.5px]">
              {formatNum(minV)}{unit ?? ''}
            </text>
            <text x="178" y="132" textAnchor="middle" className="fill-muted-foreground font-mono text-[9.5px]">
              {formatNum(maxV)}{unit ?? ''}
            </text>
          </svg>
          {hasThreshold ? (
            <p className="text-[10px] text-muted-foreground">
              {thresholdLabel ?? `阈值 ${formatNum(threshold)}${unit ?? ''}`}
            </p>
          ) : null}
        </div>
      </div>
    )
  }

  // ── 2. Horizontal Bar（水平条形图） ──
  if (kind === 'horizontalbar') {
    const primaryKey = series[0]?.key ?? 'value'
    const rows = data.slice(0, 16)
    const maxV = Math.max(
      1,
      ...rows.map((r) => Math.max(0, ...series.map((s) => asNumber(r[s.key])))),
      hasThreshold ? threshold : 0,
    )
    const activeRow = hoverIdx != null ? rows[hoverIdx] : null
    return (
      <div className={cn('rounded-lg border border-border/50 bg-card/60 p-3', className)} data-testid="gen-ui-chart" data-chart-type="horizontalBar">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          {title ? <p className="text-xs font-semibold text-foreground">{title}</p> : <span />}
          {series.length > 1 ? (
            <div className="flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground">
              {series.map((s, si) => (
                <span key={s.key} className="inline-flex items-center gap-1">
                  <span className="size-2 rounded-full" style={{ backgroundColor: s.color || palette[si % palette.length] }} />
                  <span>{s.label || s.key}</span>
                </span>
              ))}
            </div>
          ) : null}
        </div>
        <div className="space-y-1.5">
          {rows.map((row, ri) => {
            const label = String(row[xKey] ?? `#${ri + 1}`)
            return (
              <div
                key={ri}
                onMouseEnter={() => setHoverIdx(ri)}
                onMouseLeave={() => setHoverIdx(null)}
                className={cn('rounded px-1 py-0.5 transition-colors', hoverIdx === ri ? 'bg-muted/50' : '')}
              >
                <div className="mb-0.5 flex items-center justify-between gap-2 text-[11px]">
                  <span className="truncate font-medium text-foreground/90">{label}</span>
                  <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                    {series.length === 1
                      ? `${formatNum(asNumber(row[primaryKey]))}${unit ?? ''}`
                      : series.map((s) => `${s.label || s.key}:${formatNum(asNumber(row[s.key]))}`).join(' · ')}
                  </span>
                </div>
                <div className="space-y-1">
                  {series.map((s, si) => {
                    const v = Math.max(0, asNumber(row[s.key]))
                    const pct = clamp((v / maxV) * 100, 0, 100)
                    const color = (series.length === 1 && typeof row.color === 'string' && row.color) || s.color || palette[si % palette.length]
                    return (
                      <div key={s.key} className="relative h-2 w-full overflow-hidden rounded-full bg-muted/60">
                        <div
                          className="h-full rounded-full transition-all duration-200"
                          style={{ width: `${pct}%`, backgroundColor: color }}
                        />
                        {hasThreshold ? (
                          <span
                            className="absolute inset-y-0 w-0.5 bg-destructive/80"
                            style={{ left: `${clamp((threshold / maxV) * 100, 0, 100)}%` }}
                          />
                        ) : null}
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
        {activeRow && series.length > 1 ? (
          <div className="mt-1.5 flex flex-wrap items-center gap-2 rounded bg-muted/40 px-2 py-1 text-[10px]">
            <span className="font-semibold text-foreground">{String(activeRow[xKey] ?? '')}</span>
            {series.map((s) => (
              <span key={s.key} className="font-mono text-muted-foreground">
                {s.label || s.key}: <strong className="text-foreground">{formatNum(asNumber(activeRow[s.key]))}</strong>
              </span>
            ))}
          </div>
        ) : null}
      </div>
    )
  }

  // ── 3. Stacked Bar（堆叠柱状图） ──
  if (kind === 'stackedbar') {
    const vbWidth = 360
    const vbHeight = height
    const padLeft = 38
    const padRight = 14
    const padTop = 16
    const padBottom = 28
    const plotW = vbWidth - padLeft - padRight
    const plotH = vbHeight - padTop - padBottom
    const totals = data.map((row) => series.reduce((sum, s) => sum + Math.max(0, asNumber(row[s.key])), 0))
    const maxVal = Math.max(1, ...totals, hasThreshold ? threshold : 0)
    const yOf = (v: number) => padTop + plotH - (v / maxVal) * plotH
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => maxVal * t)
    const stepX = plotW / Math.max(1, data.length)
    const barW = Math.max(8, Math.min(36, stepX * 0.62))
    const activeRow = hoverIdx != null ? data[hoverIdx] : null

    return (
      <div className={cn('rounded-lg border border-border/50 bg-card/60 p-3', className)} data-testid="gen-ui-chart" data-chart-type="stackedBar">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          {title ? <p className="text-xs font-semibold text-foreground">{title}</p> : <span />}
          <div className="flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground">
            {series.map((s, si) => (
              <span key={s.key} className="inline-flex items-center gap-1">
                <span className="size-2 rounded-full" style={{ backgroundColor: s.color || palette[si % palette.length] }} />
                <span>{s.label || s.key}</span>
              </span>
            ))}
          </div>
        </div>
        <svg viewBox={`0 0 ${vbWidth} ${vbHeight}`} className="w-full overflow-visible select-none" role="img" aria-label={title ?? '堆叠柱状图'}>
          {ticks.map((t, i) => {
            const y = yOf(t)
            return (
              <g key={i}>
                <line x1={padLeft} y1={y} x2={vbWidth - padRight} y2={y} stroke="currentColor" strokeOpacity={0.1} strokeDasharray={i === 0 ? undefined : '2 3'} />
                <text x={padLeft - 5} y={y + 3.5} textAnchor="end" className="fill-muted-foreground font-mono text-[10px]">
                  {formatNum(t)}
                </text>
              </g>
            )
          })}
          {data.map((row, di) => {
            const cx = padLeft + di * stepX + stepX / 2
            let acc = 0
            return (
              <g key={di} className="cursor-pointer" onMouseEnter={() => setHoverIdx(di)} onMouseLeave={() => setHoverIdx(null)}>
                {series.map((s, si) => {
                  const val = Math.max(0, asNumber(row[s.key]))
                  const yBottom = yOf(acc)
                  acc += val
                  const yTop = yOf(acc)
                  return (
                    <rect
                      key={s.key}
                      x={cx - barW / 2}
                      y={yTop}
                      width={barW}
                      height={Math.max(0.5, yBottom - yTop)}
                      fill={s.color || palette[si % palette.length]}
                      fillOpacity={hoverIdx == null || hoverIdx === di ? 0.9 : 0.45}
                      rx={si === series.length - 1 ? 2 : 0}
                    />
                  )
                })}
              </g>
            )
          })}
          {hasThreshold ? (
            <g data-testid="gen-ui-chart-threshold">
              <line x1={padLeft} y1={yOf(threshold)} x2={vbWidth - padRight} y2={yOf(threshold)} stroke="var(--destructive, #ef4444)" strokeWidth={1.5} strokeDasharray="4 3" />
              <text x={vbWidth - padRight - 2} y={Math.max(padTop + 9, yOf(threshold) - 4)} textAnchor="end" className="fill-destructive font-mono text-[10px] font-semibold">
                {thresholdLabel ?? `阈值 ${formatNum(threshold)}`}
              </text>
            </g>
          ) : null}
          {data.map((row, di) => {
            const stride = Math.max(1, Math.ceil(data.length / 7))
            if (di % stride !== 0 && di !== data.length - 1) return null
            return (
              <text key={`x-${di}`} x={padLeft + di * stepX + stepX / 2} y={vbHeight - 8} textAnchor="middle" className="fill-muted-foreground text-[10.5px]">
                {truncateLabel(String(row[xKey] ?? ''), 8)}
              </text>
            )
          })}
        </svg>
        {activeRow ? (
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 rounded-md bg-muted/50 px-2 py-1 text-[10px]">
            <span className="font-semibold text-foreground">{String(activeRow[xKey] ?? '')}</span>
            {series.map((s, si) => (
              <span key={s.key} className="inline-flex items-center gap-1 text-muted-foreground">
                <span className="size-1.5 rounded-full" style={{ backgroundColor: s.color || palette[si % palette.length] }} />
                <span>{s.label || s.key}:</span>
                <span className="font-mono font-medium text-foreground">{formatNum(asNumber(activeRow[s.key]))}</span>
              </span>
            ))}
          </div>
        ) : null}
      </div>
    )
  }

  // ── 4. Radar（雷达图） ──
  if (kind === 'radar') {
    const axes = data.slice(0, 12)
    const count = Math.max(3, axes.length)
    const cx = 140
    const cy = 112
    const radius = 74
    const maxV =
      typeof max === 'number' && Number.isFinite(max) && max > 0
        ? max
        : Math.max(1, ...axes.flatMap((r) => series.map((s) => Math.max(0, asNumber(r[s.key])))))
    const angleOf = (i: number) => (360 / count) * i

    return (
      <div className={cn('rounded-lg border border-border/50 bg-card/60 p-3', className)} data-testid="gen-ui-chart" data-chart-type="radar">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          {title ? <p className="text-xs font-semibold text-foreground">{title}</p> : <span />}
          <div className="flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground">
            {series.map((s, si) => (
              <span key={s.key} className="inline-flex items-center gap-1">
                <span className="size-2 rounded-full" style={{ backgroundColor: s.color || palette[si % palette.length] }} />
                <span>{s.label || s.key}</span>
              </span>
            ))}
          </div>
        </div>
        <svg viewBox="0 0 280 226" className="mx-auto w-full max-w-[300px] overflow-visible select-none" role="img" aria-label={title ?? '雷达图'}>
          {[0.25, 0.5, 0.75, 1].map((ring) => {
            const pts = Array.from({ length: count }, (_, i) => {
              const p = polarPoint(cx, cy, radius * ring, angleOf(i))
              return `${p.x.toFixed(1)},${p.y.toFixed(1)}`
            }).join(' ')
            return <polygon key={ring} points={pts} fill="none" stroke="currentColor" strokeOpacity={0.14} strokeWidth={1} />
          })}
          {axes.map((row, i) => {
            const p = polarPoint(cx, cy, radius, angleOf(i))
            const lp = polarPoint(cx, cy, radius + 16, angleOf(i))
            const anchor = Math.abs(lp.x - cx) < 8 ? 'middle' : lp.x > cx ? 'start' : 'end'
            return (
              <g key={i}>
                <line x1={cx} y1={cy} x2={p.x} y2={p.y} stroke="currentColor" strokeOpacity={0.14} />
                <text
                  x={lp.x}
                  y={lp.y + 3}
                  textAnchor={anchor}
                  className={cn('text-[9.5px] cursor-pointer', hoverIdx === i ? 'fill-foreground font-semibold' : 'fill-muted-foreground')}
                  onMouseEnter={() => setHoverIdx(i)}
                  onMouseLeave={() => setHoverIdx(null)}
                >
                  {truncateLabel(String(row[xKey] ?? `#${i + 1}`), 9)}
                </text>
              </g>
            )
          })}
          {series.map((s, si) => {
            const color = s.color || palette[si % palette.length]!
            const pts = axes.map((row, i) => {
              const r = clamp(asNumber(row[s.key]) / maxV, 0, 1) * radius
              const p = polarPoint(cx, cy, r, angleOf(i))
              return { ...p, val: asNumber(row[s.key]), i }
            })
            return (
              <g key={s.key}>
                <polygon
                  points={pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
                  fill={color}
                  fillOpacity={0.18}
                  stroke={color}
                  strokeWidth={1.8}
                />
                {pts.map((p) => (
                  <circle
                    key={p.i}
                    cx={p.x}
                    cy={p.y}
                    r={hoverIdx === p.i ? 4 : 2.5}
                    fill={color}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoverIdx(p.i)}
                    onMouseLeave={() => setHoverIdx(null)}
                  />
                ))}
              </g>
            )
          })}
        </svg>
        {hoverIdx != null && axes[hoverIdx] ? (
          <div className="mt-1 flex flex-wrap items-center gap-2 rounded bg-muted/50 px-2 py-1 text-[10px]">
            <span className="font-semibold text-foreground">{String(axes[hoverIdx]![xKey] ?? '')}</span>
            {series.map((s) => (
              <span key={s.key} className="font-mono text-muted-foreground">
                {s.label || s.key}: <strong className="text-foreground">{formatNum(asNumber(axes[hoverIdx]![s.key]))}</strong>
              </span>
            ))}
          </div>
        ) : null}
      </div>
    )
  }

  // ── 5. Scatter / Bubble（散点/气泡图） ──
  if (kind === 'scatter') {
    const first = data[0] ?? {}
    const numKeys = Object.keys(first).filter((k) => typeof first[k] === 'number' || !Number.isNaN(Number(first[k])))
    const resolvedXKey = numKeys.includes(xKey) ? xKey : numKeys[0] ?? xKey
    const resolvedYKey = yKey || series[0]?.key || numKeys[1] || numKeys[0] || 'y'
    const labelKey = Object.keys(first).find((k) => typeof first[k] === 'string') ?? resolvedXKey
    const pts = data.map((row, idx) => ({
      idx,
      label: String(row[labelKey] ?? `#${idx + 1}`),
      x: asNumber(row[resolvedXKey]),
      y: asNumber(row[resolvedYKey]),
      size: sizeKey ? Math.max(0, asNumber(row[sizeKey])) : 1,
      color: (typeof row.color === 'string' && row.color) || palette[idx % palette.length]!,
    }))
    const xs = pts.map((p) => p.x)
    const ys = pts.map((p) => p.y)
    const minX = Math.min(...xs)
    const maxX = Math.max(...xs) === minX ? minX + 1 : Math.max(...xs)
    const minY = Math.min(0, ...ys, hasThreshold ? threshold : 0)
    const maxY = Math.max(...ys, hasThreshold ? threshold : minY + 1) === minY ? minY + 1 : Math.max(...ys, hasThreshold ? threshold : minY + 1)
    const maxSize = Math.max(1, ...pts.map((p) => p.size))
    const vbWidth = 360
    const vbHeight = height
    const padLeft = 38
    const padRight = 16
    const padTop = 16
    const padBottom = 26
    const plotW = vbWidth - padLeft - padRight
    const plotH = vbHeight - padTop - padBottom
    const xOf = (v: number) => padLeft + ((v - minX) / (maxX - minX)) * plotW
    const yOf = (v: number) => padTop + plotH - ((v - minY) / (maxY - minY)) * plotH
    const active = hoverIdx != null ? pts[hoverIdx] : null

    return (
      <div className={cn('rounded-lg border border-border/50 bg-card/60 p-3', className)} data-testid="gen-ui-chart" data-chart-type="scatter">
        {title ? <p className="mb-1.5 text-xs font-semibold text-foreground">{title}</p> : null}
        <svg viewBox={`0 0 ${vbWidth} ${vbHeight}`} className="w-full overflow-visible select-none" role="img" aria-label={title ?? '散点图'}>
          {[0, 0.5, 1].map((t) => {
            const yv = minY + (maxY - minY) * t
            const xv = minX + (maxX - minX) * t
            return (
              <g key={t}>
                <line x1={padLeft} y1={yOf(yv)} x2={vbWidth - padRight} y2={yOf(yv)} stroke="currentColor" strokeOpacity={0.1} strokeDasharray={t === 0 ? undefined : '2 3'} />
                <text x={padLeft - 5} y={yOf(yv) + 3} textAnchor="end" className="fill-muted-foreground font-mono text-[10px]">
                  {formatNum(yv)}
                </text>
                <text x={xOf(xv)} y={vbHeight - 8} textAnchor="middle" className="fill-muted-foreground font-mono text-[10px]">
                  {formatNum(xv)}
                </text>
              </g>
            )
          })}
          {hasThreshold ? (
            <line x1={padLeft} y1={yOf(threshold)} x2={vbWidth - padRight} y2={yOf(threshold)} stroke="var(--destructive, #ef4444)" strokeWidth={1.4} strokeDasharray="4 3" />
          ) : null}
          {pts.map((pt) => {
            const r = sizeKey ? 3.5 + (pt.size / maxSize) * 8.5 : 4.2
            return (
              <circle
                key={pt.idx}
                cx={xOf(pt.x)}
                cy={yOf(pt.y)}
                r={hoverIdx === pt.idx ? r + 1.5 : r}
                fill={pt.color}
                fillOpacity={hoverIdx == null || hoverIdx === pt.idx ? 0.85 : 0.35}
                stroke="var(--background, #fff)"
                strokeWidth={1}
                className="cursor-pointer transition-all"
                onMouseEnter={() => setHoverIdx(pt.idx)}
                onMouseLeave={() => setHoverIdx(null)}
              />
            )
          })}
        </svg>
        {active ? (
          <div className="mt-1 flex flex-wrap items-center gap-2 rounded bg-muted/50 px-2 py-1 text-[10px] font-mono">
            <span className="font-sans font-semibold text-foreground">{active.label}</span>
            <span className="text-muted-foreground">{resolvedXKey}: <strong className="text-foreground">{formatNum(active.x)}</strong></span>
            <span className="text-muted-foreground">{resolvedYKey}: <strong className="text-foreground">{formatNum(active.y)}</strong></span>
            {sizeKey ? <span className="text-muted-foreground">{sizeKey}: <strong className="text-foreground">{formatNum(active.size)}</strong></span> : null}
          </div>
        ) : null}
      </div>
    )
  }

  // ── 6. Heatmap（热力矩阵） ──
  if (kind === 'heatmap') {
    const rows = data.slice(0, 12)
    const cols = series.slice(0, 12)
    const vals = rows.flatMap((r) => cols.map((c) => asNumber(r[c.key])))
    const minV = Math.min(...vals)
    const maxV = Math.max(...vals) === minV ? minV + 1 : Math.max(...vals)
    const baseColor = cols[0]?.color || palette[0]!
    const activeVal =
      hoverCell && rows[hoverCell.row] && cols[hoverCell.col]
        ? {
            rowLabel: String(rows[hoverCell.row]![xKey] ?? `#${hoverCell.row + 1}`),
            colLabel: cols[hoverCell.col]!.label || cols[hoverCell.col]!.key,
            val: asNumber(rows[hoverCell.row]![cols[hoverCell.col]!.key]),
          }
        : null

    return (
      <div className={cn('rounded-lg border border-border/50 bg-card/60 p-3', className)} data-testid="gen-ui-chart" data-chart-type="heatmap">
        {title ? <p className="mb-2 text-xs font-semibold text-foreground">{title}</p> : null}
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-1 text-[10px]">
            <thead>
              <tr>
                <th className="px-1 text-left font-normal text-muted-foreground" />
                {cols.map((c) => (
                  <th key={c.key} className="px-1 py-0.5 text-center font-medium text-muted-foreground">
                    {truncateLabel(c.label || c.key, 8)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, ri) => (
                <tr key={ri}>
                  <td className="whitespace-nowrap pr-2 font-medium text-foreground/85">
                    {truncateLabel(String(row[xKey] ?? `#${ri + 1}`), 10)}
                  </td>
                  {cols.map((col, ci) => {
                    const v = asNumber(row[col.key])
                    const ratio = clamp((v - minV) / (maxV - minV), 0, 1)
                    const opacity = 0.12 + ratio * 0.82
                    const isHot = hoverCell?.row === ri && hoverCell?.col === ci
                    return (
                      <td
                        key={col.key}
                        onMouseEnter={() => setHoverCell({ row: ri, col: ci })}
                        onMouseLeave={() => setHoverCell(null)}
                        className={cn(
                          'relative h-7 min-w-[34px] cursor-pointer rounded text-center font-mono transition-transform',
                          isHot ? 'ring-1 ring-foreground/60' : '',
                        )}
                      >
                        <span
                          className="absolute inset-0 rounded"
                          style={{ backgroundColor: baseColor, opacity }}
                        />
                        <span className={cn('relative z-10 text-[9.5px] font-medium', ratio > 0.58 ? 'text-white' : 'text-foreground')}>
                          {formatNum(v)}
                        </span>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {activeVal ? (
          <div className="mt-1.5 rounded bg-muted/50 px-2 py-1 text-[10px] text-muted-foreground">
            <strong className="text-foreground">{activeVal.rowLabel}</strong> × <strong className="text-foreground">{activeVal.colLabel}</strong>:{' '}
            <span className="font-mono font-semibold text-foreground">{formatNum(activeVal.val)}{unit ?? ''}</span>
          </div>
        ) : null}
      </div>
    )
  }

  // ── 7. Funnel（漏斗图） ──
  if (kind === 'funnel') {
    const primaryKey = series[0]?.key ?? 'value'
    const stages = data.slice(0, 10).map((row, idx) => ({
      label: String(row[xKey] ?? `阶段 ${idx + 1}`),
      value: Math.max(0, asNumber(row[primaryKey])),
      color: (typeof row.color === 'string' && row.color) || palette[idx % palette.length]!,
    }))
    const maxV = Math.max(1, stages[0]?.value ?? 1, ...stages.map((s) => s.value))
    return (
      <div className={cn('rounded-lg border border-border/50 bg-card/60 p-3', className)} data-testid="gen-ui-chart" data-chart-type="funnel">
        {title ? <p className="mb-2 text-xs font-semibold text-foreground">{title}</p> : null}
        <div className="space-y-1.5">
          {stages.map((stage, idx) => {
            const widthPct = Math.max(18, (stage.value / maxV) * 100)
            const convPct = idx === 0 || !stages[0]?.value ? 100 : (stage.value / stages[0]!.value) * 100
            return (
              <div
                key={idx}
                onMouseEnter={() => setHoverIdx(idx)}
                onMouseLeave={() => setHoverIdx(null)}
                className="flex flex-col items-center"
              >
                <div
                  className={cn(
                    'flex h-7 items-center justify-between gap-2 rounded-md px-2.5 text-[11px] font-medium text-white transition-all',
                    hoverIdx != null && hoverIdx !== idx ? 'opacity-65' : 'opacity-95',
                  )}
                  style={{ width: `${widthPct}%`, backgroundColor: stage.color }}
                >
                  <span className="truncate">{stage.label}</span>
                  <span className="shrink-0 font-mono text-[10px]">
                    {formatNum(stage.value)}{unit ?? ''} ({convPct.toFixed(0)}%)
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  // ── 8. Waterfall（瀑布图） ──
  if (kind === 'waterfall') {
    const primaryKey = series[0]?.key ?? 'value'
    const items = data.slice(0, 14)
    let running = 0
    const bars = items.map((row, idx) => {
      const val = asNumber(row[primaryKey])
      const isTotal = row.isTotal === true || row.total === true
      const start = isTotal ? 0 : running
      const end = isTotal ? (val !== 0 ? val : running) : running + val
      if (!isTotal) running = end
      return {
        idx,
        label: String(row[xKey] ?? `#${idx + 1}`),
        delta: isTotal ? end : val,
        start,
        end,
        isTotal,
      }
    })
    const allY = bars.flatMap((b) => [b.start, b.end, 0])
    const minY = Math.min(...allY)
    const maxY = Math.max(...allY) === minY ? minY + 1 : Math.max(...allY)
    const vbWidth = 360
    const vbHeight = height
    const padLeft = 38
    const padRight = 14
    const padTop = 16
    const padBottom = 28
    const plotW = vbWidth - padLeft - padRight
    const plotH = vbHeight - padTop - padBottom
    const yOf = (v: number) => padTop + plotH - ((v - minY) / (maxY - minY)) * plotH
    const stepX = plotW / Math.max(1, bars.length)
    const barW = Math.max(10, Math.min(34, stepX * 0.62))
    const active = hoverIdx != null ? bars[hoverIdx] : null

    return (
      <div className={cn('rounded-lg border border-border/50 bg-card/60 p-3', className)} data-testid="gen-ui-chart" data-chart-type="waterfall">
        {title ? <p className="mb-1.5 text-xs font-semibold text-foreground">{title}</p> : null}
        <svg viewBox={`0 0 ${vbWidth} ${vbHeight}`} className="w-full overflow-visible select-none" role="img" aria-label={title ?? '瀑布图'}>
          {[0, 0.5, 1].map((t) => {
            const yv = minY + (maxY - minY) * t
            return (
              <g key={t}>
                <line x1={padLeft} y1={yOf(yv)} x2={vbWidth - padRight} y2={yOf(yv)} stroke="currentColor" strokeOpacity={0.1} strokeDasharray={t === 0 ? undefined : '2 3'} />
                <text x={padLeft - 5} y={yOf(yv) + 3} textAnchor="end" className="fill-muted-foreground font-mono text-[10px]">
                  {formatNum(yv)}
                </text>
              </g>
            )
          })}
          {bars.map((b, i) => {
            const x = padLeft + i * stepX + (stepX - barW) / 2
            const yTop = Math.min(yOf(b.start), yOf(b.end))
            const h = Math.max(1.5, Math.abs(yOf(b.end) - yOf(b.start)))
            const fill = b.isTotal
              ? palette[0]!
              : b.delta >= 0
                ? 'var(--chart-2, #10b981)'
                : 'var(--destructive, #ef4444)'
            const nextBar = bars[i + 1]
            return (
              <g key={i} className="cursor-pointer" onMouseEnter={() => setHoverIdx(i)} onMouseLeave={() => setHoverIdx(null)}>
                <rect x={x} y={yTop} width={barW} height={h} rx={2} fill={fill} fillOpacity={hoverIdx == null || hoverIdx === i ? 0.9 : 0.45} />
                {nextBar ? (
                  <line
                    x1={x + barW}
                    y1={yOf(b.end)}
                    x2={padLeft + (i + 1) * stepX + (stepX - barW) / 2}
                    y2={yOf(b.end)}
                    stroke="currentColor"
                    strokeOpacity={0.22}
                    strokeDasharray="2 2"
                  />
                ) : null}
                <text x={x + barW / 2} y={vbHeight - 8} textAnchor="middle" className="fill-muted-foreground text-[10px]">
                  {truncateLabel(b.label, 7)}
                </text>
              </g>
            )
          })}
        </svg>
        {active ? (
          <div className="mt-1 flex items-center gap-2 rounded bg-muted/50 px-2 py-1 text-[10px] font-mono">
            <span className="font-sans font-semibold text-foreground">{active.label}</span>
            <span className="text-muted-foreground">
              {active.isTotal ? '合计' : '变化'}:{' '}
              <strong className="text-foreground">
                {!active.isTotal && active.delta > 0 ? '+' : ''}
                {formatNum(active.delta)}{unit ?? ''}
              </strong>
            </span>
            <span className="text-muted-foreground">累计: <strong className="text-foreground">{formatNum(active.end)}{unit ?? ''}</strong></span>
          </div>
        ) : null}
      </div>
    )
  }

  // ── 9. Treemap（矩形树图） ──
  if (kind === 'treemap') {
    const primaryKey = series[0]?.key ?? 'value'
    const items = data.slice(0, 20).map((row, idx) => ({
      idx,
      label: String(row[xKey] ?? `#${idx + 1}`),
      value: Math.max(0, asNumber(row[primaryKey])),
      color: (typeof row.color === 'string' && row.color) || palette[idx % palette.length]!,
    }))
    const total = items.reduce((s, item) => s + item.value, 0) || 1
    const rects = layoutTreemap(items, 2, 2, 356, Math.max(150, height) - 4, total)
    const active = hoverIdx != null ? rects.find((r) => r.idx === hoverIdx) : null

    return (
      <div className={cn('rounded-lg border border-border/50 bg-card/60 p-3', className)} data-testid="gen-ui-chart" data-chart-type="treemap">
        {title ? <p className="mb-1.5 text-xs font-semibold text-foreground">{title}</p> : null}
        <svg viewBox={`0 0 360 ${Math.max(150, height)}`} className="w-full select-none" role="img" aria-label={title ?? '矩形树图'}>
          {rects.map((r) => (
            <g key={r.idx} className="cursor-pointer" onMouseEnter={() => setHoverIdx(r.idx)} onMouseLeave={() => setHoverIdx(null)}>
              <rect
                x={r.x + 1}
                y={r.y + 1}
                width={Math.max(1, r.w - 2)}
                height={Math.max(1, r.h - 2)}
                rx={4}
                fill={r.color}
                fillOpacity={hoverIdx == null || hoverIdx === r.idx ? 0.86 : 0.45}
              />
              {r.w > 46 && r.h > 26 ? (
                <text x={r.x + 7} y={r.y + 15} className="fill-white text-[10px] font-semibold">
                  {truncateLabel(r.label, Math.max(4, Math.floor((r.w - 12) / 8)))}
                </text>
              ) : null}
              {r.w > 46 && r.h > 38 ? (
                <text x={r.x + 7} y={r.y + 28} className="fill-white/90 font-mono text-[9.5px]">
                  {formatNum(r.value)} ({r.pct}%)
                </text>
              ) : null}
            </g>
          ))}
        </svg>
        {active ? (
          <div className="mt-1 flex items-center gap-2 rounded bg-muted/50 px-2 py-1 text-[10px]">
            <span className="size-2 rounded-xs" style={{ backgroundColor: active.color }} />
            <span className="font-semibold text-foreground">{active.label}</span>
            <span className="font-mono text-muted-foreground">{formatNum(active.value)}{unit ?? ''} ({active.pct}%)</span>
          </div>
        ) : null}
      </div>
    )
  }

  return null
}
