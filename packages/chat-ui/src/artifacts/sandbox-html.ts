/**
 * 隔离沙箱 HTML 文档组装共享底座（`ArtifactFrame` 与 `McpAppHost` 共用）：
 * - 剥离 `<base>` 与全部 `<meta>`，保证宿主 CSP 永远在任何主动内容之前生效；
 * - 仅搬运 `<html>` 之前与 `<head>` 内的 `<style>`/`<script>` 到受控 `<head>`（保持相对顺序）；
 * - `<body>` 内脚本与样式原地保留，兼容片段、完整 HTML、缺失 `<head>` 与未闭合标签。
 */
export function stripHostileHtmlHead(html: string): string {
  return html.replace(/<base\b[^>]*>/gi, '').replace(/<meta\b[^>]*>/gi, '')
}

export function splitSandboxHtmlDocument(source: string): {
  headAssets: string[]
  bodyContent: string
} {
  const cleaned = stripHostileHtmlHead(source)
  const headAssets: string[] = []
  const extractAssets = (segment: string): string =>
    segment.replace(/<(style|script)\b[^>]*>([\s\S]*?)(<\/\1\s*>|$)/gi, (match) => {
      headAssets.push(match)
      return ''
    })

  let bodyContent: string
  if (/<\s*html[\s>]/i.test(cleaned)) {
    const htmlAt = cleaned.search(/<\s*html[\s>]/i)
    bodyContent = extractAssets(cleaned.slice(0, htmlAt))
    const rest = cleaned.slice(htmlAt)
    const headMatch = /<\s*head\b[^>]*>([\s\S]*?)(<\/\s*head\s*>|$)/i.exec(rest)
    let bodyRest = rest
    if (headMatch) {
      extractAssets(headMatch[1] ?? '')
      bodyRest = rest.replace(headMatch[0], '')
    }
    bodyContent += bodyRest.replace(/<\/?\s*(html|head|body)\b[^>]*>/gi, '')
  } else {
    bodyContent = cleaned.replace(/<\/?\s*(html|head|body)\b[^>]*>/gi, '')
  }

  return { headAssets, bodyContent }
}

export interface AssembleSandboxDocumentOptions {
  source: string
  csp: string
  htmlAttrs?: string
  headPrefix?: string
  bodySuffix?: string
}

export function assembleSandboxDocument({
  source,
  csp,
  htmlAttrs,
  headPrefix = '',
  bodySuffix = '',
}: AssembleSandboxDocumentOptions): string {
  const { headAssets, bodyContent } = splitSandboxHtmlDocument(source)
  const attrPart = htmlAttrs ? ` ${htmlAttrs}` : ''
  const cspMeta = `<meta http-equiv="Content-Security-Policy" content="${csp}">`
  return (
    `<!DOCTYPE html><html${attrPart}><head><meta charset="utf-8">` +
    `${cspMeta}${headPrefix}${headAssets.join('')}</head><body>${bodyContent}${bodySuffix}</body></html>`
  )
}
