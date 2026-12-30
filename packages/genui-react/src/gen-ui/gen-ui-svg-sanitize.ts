/**
 * 安全内联 SVG 纯函数白名单清洗器（零外部重依赖，防御 XSS / SSRF / mXSS）：
 * - 基于 `DOMParser('image/svg+xml')` 校验并按白名单递归重建受控 XML 序列化串；
 * - 严格剔除 `script`、`foreignObject`、`image`、`use`、`iframe`、`style`、`animate*`、
 *   所有 `on*` 事件属性、以及任何含 `javascript:` / `data:` / 远程 `url(...)` / 外部 `href` 的属性；
 * - 自动校验/补全 `viewBox` 与响应式 `width="100%"`，并支持可选 `idPrefix` 隔离多张内联 SVG 的内部 `#id` 引用。
 */

export const SVG_VISUAL_MAX_BYTES = 32 * 1024
export const SVG_VISUAL_MAX_NODES = 400
export const SVG_VISUAL_DEFAULT_VIEWBOX = '0 0 600 240'

const ALLOWED_SVG_TAG_CANONICAL: Record<string, string> = {
  svg: 'svg',
  g: 'g',
  path: 'path',
  rect: 'rect',
  circle: 'circle',
  ellipse: 'ellipse',
  line: 'line',
  polyline: 'polyline',
  polygon: 'polygon',
  text: 'text',
  tspan: 'tspan',
  defs: 'defs',
  lineargradient: 'linearGradient',
  radialgradient: 'radialGradient',
  stop: 'stop',
  marker: 'marker',
  clippath: 'clipPath',
  title: 'title',
  desc: 'desc',
}

const ALLOWED_SVG_ATTR_CANONICAL: Record<string, string> = {
  viewbox: 'viewBox',
  width: 'width',
  height: 'height',
  x: 'x',
  y: 'y',
  x1: 'x1',
  y1: 'y1',
  x2: 'x2',
  y2: 'y2',
  cx: 'cx',
  cy: 'cy',
  r: 'r',
  rx: 'rx',
  ry: 'ry',
  d: 'd',
  points: 'points',
  transform: 'transform',
  preserveaspectratio: 'preserveAspectRatio',
  id: 'id',
  'clip-path': 'clip-path',
  'marker-start': 'marker-start',
  'marker-mid': 'marker-mid',
  'marker-end': 'marker-end',
  fill: 'fill',
  'fill-opacity': 'fill-opacity',
  'fill-rule': 'fill-rule',
  stroke: 'stroke',
  'stroke-width': 'stroke-width',
  'stroke-opacity': 'stroke-opacity',
  'stroke-linecap': 'stroke-linecap',
  'stroke-linejoin': 'stroke-linejoin',
  'stroke-dasharray': 'stroke-dasharray',
  'stroke-dashoffset': 'stroke-dashoffset',
  'stroke-miterlimit': 'stroke-miterlimit',
  opacity: 'opacity',
  color: 'color',
  'vector-effect': 'vector-effect',
  'text-anchor': 'text-anchor',
  'dominant-baseline': 'dominant-baseline',
  'alignment-baseline': 'alignment-baseline',
  'baseline-shift': 'baseline-shift',
  dx: 'dx',
  dy: 'dy',
  'font-size': 'font-size',
  'font-weight': 'font-weight',
  'font-family': 'font-family',
  'font-style': 'font-style',
  'letter-spacing': 'letter-spacing',
  'text-decoration': 'text-decoration',
  offset: 'offset',
  'stop-color': 'stop-color',
  'stop-opacity': 'stop-opacity',
  gradientunits: 'gradientUnits',
  gradienttransform: 'gradientTransform',
  spreadmethod: 'spreadMethod',
  fx: 'fx',
  fy: 'fy',
  fr: 'fr',
  refx: 'refX',
  refy: 'refY',
  markerwidth: 'markerWidth',
  markerheight: 'markerHeight',
  markerunits: 'markerUnits',
  orient: 'orient',
  clippathunits: 'clipPathUnits',
  role: 'role',
  'aria-label': 'aria-label',
  'aria-hidden': 'aria-hidden',
  focusable: 'focusable',
}

const CSS_VAR_CANONICAL_FALLBACKS: Record<string, { name: string; fallback?: string }> = {
  '--foreground': { name: '--foreground', fallback: 'currentColor' },
  '--muted-foreground': { name: '--muted-foreground', fallback: '#71717a' },
  '--background': { name: '--background', fallback: 'transparent' },
  '--card': { name: '--card', fallback: 'transparent' },
  '--card-foreground': { name: '--card-foreground', fallback: 'currentColor' },
  '--muted': { name: '--muted', fallback: '#f4f4f5' },
  '--border': { name: '--border', fallback: '#e4e4e7' },
  '--primary': { name: '--primary', fallback: '#2563eb' },
  '--primary-foreground': { name: '--primary-foreground', fallback: '#ffffff' },
  '--secondary': { name: '--secondary', fallback: '#f4f4f5' },
  '--secondary-foreground': { name: '--secondary-foreground', fallback: 'currentColor' },
  '--accent': { name: '--accent', fallback: '#eff6ff' },
  '--accent-foreground': { name: '--accent-foreground', fallback: '#1d4ed8' },
  '--destructive': { name: '--destructive', fallback: '#dc2626' },
  '--ring': { name: '--ring', fallback: '#2563eb' },
  '--surface': { name: '--muted', fallback: '#f4f4f5' },
  '--fg': { name: '--foreground', fallback: 'currentColor' },
  '--muted-fg': { name: '--muted-foreground', fallback: '#71717a' },
  '--bg': { name: '--background', fallback: 'transparent' },
  '--primary-fg': { name: '--primary-foreground', fallback: '#ffffff' },
  '--success': { name: '--chart-2', fallback: '#10b981' },
  '--warning': { name: '--chart-3', fallback: '#f59e0b' },
  '--danger': { name: '--destructive', fallback: '#dc2626' },
  '--chart-1': { name: '--chart-1', fallback: '#2563eb' },
  '--chart-2': { name: '--chart-2', fallback: '#10b981' },
  '--chart-3': { name: '--chart-3', fallback: '#f59e0b' },
  '--chart-4': { name: '--chart-4', fallback: '#8b5cf6' },
  '--chart-5': { name: '--chart-5', fallback: '#ef4444' },
}

const LOCAL_URL_REF_RE = /^url\(\s*#([a-zA-Z_][\w-]{0,63})\s*\)$/
const VALID_ID_RE = /^[a-zA-Z_][\w-]{0,63}$/
const DANGEROUS_VALUE_RE = /(?:\b(?:javascript|vbscript|data)\s*:|expression\s*\(|@import|[\u0000-\u0008\u000b\u000c\u000e-\u001f])/i
const PATH_DATA_RE = /^[MmZzLlHhVvCcSsQqTtAa0-9\s.,+-eE]+$/
const POINTS_RE = /^[0-9\s.,+-eE]+$/
const PAINT_ATTRS = new Set(['fill', 'stroke', 'stop-color', 'color'])
const URL_REF_ATTRS = new Set(['clip-path', 'marker-start', 'marker-mid', 'marker-end'])
const TEXT_ONLY_TAGS = new Set(['text', 'tspan', 'title', 'desc'])

export interface SanitizeInlineSvgOptions {
  /** 可选内部 `#id` 命名空间前缀，避免同页多张内联 SVG 的渐变/marker ID 冲突 */
  idPrefix?: string
}

export type SanitizeInlineSvgResult =
  | { ok: true; svg: string }
  | { ok: false; reason: string }

function escapeXmlText(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function escapeXmlAttr(input: string): string {
  return escapeXmlText(input)
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function parsePositiveNumber(raw: string | null): number | null {
  if (!raw) return null
  const match = /^\s*([0-9]+(?:\.[0-9]+)?)(?:px)?\s*$/i.exec(raw)
  if (!match) return null
  const n = Number(match[1])
  return Number.isFinite(n) && n > 0 ? n : null
}

function normalizeViewBox(raw: string | null, widthAttr: string | null, heightAttr: string | null): string {
  if (raw) {
    const parts = raw.trim().split(/[\s,]+/).map(Number)
    if (parts.length === 4 && parts.every(Number.isFinite) && parts[2]! > 0 && parts[3]! > 0) {
      return `${parts[0]} ${parts[1]} ${parts[2]} ${parts[3]}`
    }
  }
  const w = parsePositiveNumber(widthAttr)
  const h = parsePositiveNumber(heightAttr)
  if (w && h) return `0 0 ${w} ${h}`
  return SVG_VISUAL_DEFAULT_VIEWBOX
}

function normalizeSafeCssVarToken(raw: string): string | null {
  const inner = raw.trim()
  if (!inner.startsWith('var(') || !inner.endsWith(')')) return null
  const body = inner.slice(4, -1).trim()
  const commaIdx = body.indexOf(',')
  const varName = (commaIdx >= 0 ? body.slice(0, commaIdx) : body).trim()
  const spec = CSS_VAR_CANONICAL_FALLBACKS[varName]
  if (!spec) return null
  if (commaIdx < 0) {
    return spec.fallback ? `var(${spec.name}, ${spec.fallback})` : `var(${spec.name})`
  }
  const fallback = body.slice(commaIdx + 1).trim()
  if (!fallback || DANGEROUS_VALUE_RE.test(fallback) || /url\s*\(|[;{}<>]/i.test(fallback)) {
    return null
  }
  return `var(${spec.name}, ${fallback})`
}

function sanitizeAttributeValue(
  canonicalAttr: string,
  rawValue: string,
  idPrefix: string,
): string | null {
  const value = rawValue.trim()
  if (!value || value.length > 4096) return null
  if (DANGEROUS_VALUE_RE.test(value)) return null

  if (canonicalAttr === 'id') {
    if (!VALID_ID_RE.test(value)) return null
    return idPrefix ? `${idPrefix}${value}` : value
  }

  if (URL_REF_ATTRS.has(canonicalAttr)) {
    if (value === 'none') return 'none'
    const refMatch = LOCAL_URL_REF_RE.exec(value)
    if (!refMatch) return null
    const target = refMatch[1]!
    return `url(#${idPrefix ? `${idPrefix}${target}` : target})`
  }

  if (PAINT_ATTRS.has(canonicalAttr)) {
    if (/url\s*\(/i.test(value)) {
      const refMatch = LOCAL_URL_REF_RE.exec(value)
      if (!refMatch) return null
      const target = refMatch[1]!
      return `url(#${idPrefix ? `${idPrefix}${target}` : target})`
    }
    if (/^var\s*\(/i.test(value)) {
      return normalizeSafeCssVarToken(value)
    }
    if (/var\s*\(/i.test(value)) {
      // color-mix(...) 等内嵌 var(...) 时逐个核验并规范化 var token，禁止非白名单变量
      let valid = true
      const normalized = value.replace(/var\([^()]+\)/gi, (token) => {
        const next = normalizeSafeCssVarToken(token)
        if (!next) {
          valid = false
          return token
        }
        return next
      })
      if (!valid) return null
      if (/[;{}<>]/.test(normalized)) return null
      return normalized
    }
    if (/[;{}<>]/.test(value)) return null
    return value
  }

  // 非 paint / url 引用属性一律禁止 url(...)
  if (/url\s*\(/i.test(value)) return null

  if (canonicalAttr === 'd') {
    return PATH_DATA_RE.test(value) ? value : null
  }
  if (canonicalAttr === 'points') {
    return POINTS_RE.test(value) ? value : null
  }
  if (canonicalAttr === 'transform' || canonicalAttr === 'gradientTransform') {
    return /^[a-zA-Z0-9\s.,()+-]+$/.test(value) ? value : null
  }
  if (canonicalAttr === 'font-family') {
    return /^[a-zA-Z0-9\s,'"-]+$/.test(value) ? value : null
  }

  if (/[<>]/.test(value)) return null
  return value
}

export function sanitizeInlineSvg(
  rawSvg: string,
  options?: SanitizeInlineSvgOptions,
): SanitizeInlineSvgResult {
  if (typeof rawSvg !== 'string' || !rawSvg.trim()) {
    return { ok: false, reason: 'SVG 内容为空' }
  }
  if (new TextEncoder().encode(rawSvg).byteLength > SVG_VISUAL_MAX_BYTES) {
    return { ok: false, reason: 'SVG 体积超过 32KiB 上限' }
  }
  if (/<!(?:DOCTYPE|ENTITY)\b/i.test(rawSvg)) {
    return { ok: false, reason: '禁止包含 DOCTYPE 或 XML 实体声明' }
  }
  if (typeof DOMParser === 'undefined') {
    return { ok: false, reason: '当前运行环境不支持 SVG 解析' }
  }

  const cleanedSource = rawSvg
    .trim()
    .replace(/^<\?xml[\s\S]*?\?>\s*/i, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .trim()

  if (!/^<svg\b/i.test(cleanedSource)) {
    return { ok: false, reason: '根节点必须为 <svg>' }
  }

  const parser = new DOMParser()
  const doc = parser.parseFromString(cleanedSource, 'image/svg+xml')
  const root = doc.documentElement
  if (
    !root ||
    root.tagName.toLowerCase() !== 'svg' ||
    doc.getElementsByTagName('parsererror').length > 0
  ) {
    return { ok: false, reason: 'SVG XML 语法无效，请检查标签闭合与属性引号' }
  }

  const rawPrefix = options?.idPrefix?.trim() ?? ''
  const idPrefix = rawPrefix && VALID_ID_RE.test(rawPrefix) ? `${rawPrefix}-` : ''
  let nodeCount = 0

  const serializeElement = (el: Element, isRoot: boolean): string | null => {
    const tagLower = el.tagName.toLowerCase()
    const canonicalTag = ALLOWED_SVG_TAG_CANONICAL[tagLower]
    if (!canonicalTag) return null

    nodeCount += 1
    if (nodeCount > SVG_VISUAL_MAX_NODES) return null

    const attrs: string[] = []
    if (isRoot) {
      const viewBox = normalizeViewBox(
        el.getAttribute('viewBox') ?? el.getAttribute('viewbox'),
        el.getAttribute('width'),
        el.getAttribute('height'),
      )
      attrs.push('xmlns="http://www.w3.org/2000/svg"')
      attrs.push(`viewBox="${escapeXmlAttr(viewBox)}"`)
      attrs.push('width="100%"')
    }

    for (const attr of Array.from(el.attributes)) {
      const attrLower = attr.name.toLowerCase()
      if (attrLower.startsWith('on')) continue
      if (attrLower === 'xmlns' || attrLower.startsWith('xmlns:')) continue
      if (isRoot && (attrLower === 'viewbox' || attrLower === 'width' || attrLower === 'height')) {
        continue
      }
      const canonicalAttr = ALLOWED_SVG_ATTR_CANONICAL[attrLower]
      if (!canonicalAttr) continue
      const safeVal = sanitizeAttributeValue(canonicalAttr, attr.value, idPrefix)
      if (safeVal === null) continue
      attrs.push(`${canonicalAttr}="${escapeXmlAttr(safeVal)}"`)
    }

    const childParts: string[] = []
    for (const child of Array.from(el.childNodes)) {
      if (child.nodeType === 1) {
        const serialized = serializeElement(child as Element, false)
        if (serialized) childParts.push(serialized)
      } else if (child.nodeType === 3 && TEXT_ONLY_TAGS.has(tagLower)) {
        const text = child.nodeValue ?? ''
        if (text) childParts.push(escapeXmlText(text))
      }
    }

    const attrStr = attrs.length > 0 ? ` ${attrs.join(' ')}` : ''
    if (childParts.length === 0) {
      return `<${canonicalTag}${attrStr}/>`
    }
    return `<${canonicalTag}${attrStr}>${childParts.join('')}</${canonicalTag}>`
  }

  const serializedRoot = serializeElement(root, true)
  if (!serializedRoot) {
    return { ok: false, reason: 'SVG 不包含有效安全矢量节点' }
  }
  return { ok: true, svg: serializedRoot }
}
