import { useId, useMemo } from 'react'
import { evaluateGenUiExpr } from '@yitom/genui-core/expression'
import { num, rStr } from './gen-ui-helpers.js'
import { sanitizeInlineSvg } from './gen-ui-svg-sanitize.js'
import type { GenUiComponentProps } from './gen-ui-types.js'

const SVG_VISUAL_MIN_HEIGHT = 64
const SVG_VISUAL_MAX_HEIGHT = 640
const SVG_VISUAL_DEFAULT_HEIGHT = 360

function formatSvgExprValue(val: unknown): string {
  if (val === null || val === undefined) return ''
  let raw: string
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) raw = '0'
    else raw = Number.isInteger(val) ? String(val) : val.toFixed(2).replace(/\.?0+$/, '')
  } else if (typeof val === 'boolean') {
    raw = val ? 'true' : 'false'
  } else if (Array.isArray(val)) {
    raw = val.join('、')
  } else {
    raw = String(val)
  }
  // 在 XML 解析前转义特殊字符，防止动态用户输入破坏属性值或注入额外标签
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** 对 SVG 模板中的 `{{expr}}` 做 0ms 求值与 XML 安全转义。 */
export function interpolateSvgTemplate(
  template: string,
  scope: Record<string, unknown>,
): string {
  if (!template.includes('{{')) return template
  return template.replace(/\{\{([^{}]+)\}\}/g, (_match, expr: string) => {
    const val = evaluateGenUiExpr(expr, scope)
    return formatSvgExprValue(val)
  })
}

export function SvgVisualComp({ props, runtime }: GenUiComponentProps) {
  const scope = runtime.resolvedState
  const rawTemplate =
    typeof props.svg === 'string'
      ? props.svg
      : typeof props.code === 'string'
        ? props.code
        : typeof props.markup === 'string'
          ? props.markup
          : ''
  const title = rStr(props.title, scope).trim()
  const caption = rStr(props.caption, scope).trim()
  const maxHeight = Math.min(
    SVG_VISUAL_MAX_HEIGHT,
    Math.max(SVG_VISUAL_MIN_HEIGHT, Math.round(num(props.maxHeight, SVG_VISUAL_DEFAULT_HEIGHT))),
  )

  const reactId = useId()
  const idPrefix = useMemo(
    () => `svgv_${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`,
    [reactId],
  )

  const sanitized = useMemo(() => {
    const interpolated = interpolateSvgTemplate(rawTemplate, scope)
    return sanitizeInlineSvg(interpolated, { idPrefix })
  }, [rawTemplate, scope, idPrefix])

  return (
    <figure
      className="min-w-0 overflow-hidden rounded-xl border border-border/60 bg-card/60"
      data-testid="gen-ui-svg-visual"
    >
      {title ? (
        <div className="border-b border-border/45 px-3 py-1.5 text-[11px] font-medium text-foreground/90">
          {title}
        </div>
      ) : null}
      {sanitized.ok ? (
        <div
          className="flex items-center justify-center overflow-x-auto px-3 py-2.5 [&_svg]:block [&_svg]:h-auto [&_svg]:w-full"
          style={{ ['--svg-visual-max-h' as string]: `${maxHeight}px` }}
        >
          <div
            className="w-full [&_svg]:max-h-[var(--svg-visual-max-h)]"
            data-testid="gen-ui-svg-canvas"
            dangerouslySetInnerHTML={{ __html: sanitized.svg }}
          />
        </div>
      ) : (
        <div
          role="status"
          data-testid="gen-ui-svg-error"
          className="px-3 py-2.5 text-[11px] text-muted-foreground"
        >
          无法渲染矢量图：{sanitized.reason}
        </div>
      )}
      {caption ? (
        <figcaption className="border-t border-border/40 px-3 py-1.5 text-[10px] leading-relaxed text-muted-foreground">
          {caption}
        </figcaption>
      ) : null}
    </figure>
  )
}
