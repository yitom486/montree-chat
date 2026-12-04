/**
 * MCP Apps (SEP-1865) 跨仓协议契约与校验工具。
 *
 * 兼容标准 MCP Apps 资源 (`ui://...`, `text/html;profile=mcp-app`) 与
 * `_meta.ui.resourceUri` 工具元数据，零第三方运行时依赖。
 */

export const MCP_APP_MIME_TYPE = 'text/html;profile=mcp-app' as const
export const MCP_APP_PROTOCOL_VERSION = '2026-01-26' as const
export const MCP_APP_MAX_HTML_BYTES = 192 * 1024
export const MCP_APP_MAX_TITLE_CHARS = 200
export const MCP_APP_MAX_SUMMARY_CHARS = 1000
export const MCP_APP_MAX_URI_CHARS = 512

export interface McpAppCspConfig {
  connectDomains?: string[]
  resourceDomains?: string[]
}

export interface McpAppToolResultPayload {
  content?: Array<{ type: string; text?: string; [key: string]: unknown }>
  structuredContent?: Record<string, unknown>
  isError?: boolean
}

export interface PresentMcpApp {
  schemaVersion: 1
  kind: 'mcp-app'
  id: string
  title: string
  summary?: string
  documentFingerprint?: string
  documentLabel?: string
  /** SEP-1865 资源 URI，必须为 `ui://...` */
  resourceUri: string
  /** 可选内联 HTML（来自工具附带或宿主预读）；缺省时由宿主 `onReadResource(resourceUri)` 懒加载 */
  html?: string
  toolName?: string
  toolInput?: Record<string, unknown>
  toolResult?: McpAppToolResultPayload
  csp?: McpAppCspConfig
}

export type McpAppDisplayMode = 'inline' | 'fullscreen'
export type McpAppTheme = 'light' | 'dark' | 'sepia'

export interface McpAppHostContext {
  theme: McpAppTheme
  displayMode: McpAppDisplayMode
  availableDisplayModes: McpAppDisplayMode[]
  locale?: string
}

const UI_URI_RE = /^ui:\/\/[A-Za-z0-9._~:/?#[\]@!$&'()*+,;=%-]+$/
const SAFE_ORIGIN_RE = /^https:\/\/[A-Za-z0-9.-]+(?::\d{1,5})?$/

function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length
}

export function isValidMcpAppUri(uri: unknown): uri is string {
  return typeof uri === 'string' && uri.length > 5 && uri.length <= MCP_APP_MAX_URI_CHARS && UI_URI_RE.test(uri)
}

export function sanitizeMcpAppCsp(raw: unknown): McpAppCspConfig | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const obj = raw as Record<string, unknown>
  const filterDomains = (list: unknown): string[] | undefined => {
    if (!Array.isArray(list)) return undefined
    const valid = list
      .filter((item): item is string => typeof item === 'string' && SAFE_ORIGIN_RE.test(item.trim()))
      .map((item) => item.trim())
      .slice(0, 12)
    return valid.length > 0 ? valid : undefined
  }
  const connectDomains = filterDomains(obj.connectDomains)
  const resourceDomains = filterDomains(obj.resourceDomains)
  if (!connectDomains && !resourceDomains) return undefined
  return {
    ...(connectDomains ? { connectDomains } : {}),
    ...(resourceDomains ? { resourceDomains } : {}),
  }
}

/**
 * 从标准 MCP Tool / CallToolResult 的 `_meta` 中提取 SEP-1865 `ui://` resourceUri。
 * 兼容 `_meta.ui.resourceUri` 与早期草案 `_meta['ui/resourceUri']`。
 */
export function extractMcpAppResourceUri(meta: unknown): string | null {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return null
  const record = meta as Record<string, unknown>
  const nested = record.ui
  if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
    const uri = (nested as Record<string, unknown>).resourceUri
    if (isValidMcpAppUri(uri)) return uri
  }
  const flat = record['ui/resourceUri']
  if (isValidMcpAppUri(flat)) return flat
  return null
}

function stableHash(input: string): string {
  let hash = 2166136261
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36).padStart(7, '0')
}

export function buildMcpAppPresentResult(args: {
  title?: unknown
  summary?: unknown
  resourceUri?: unknown
  html?: unknown
  toolName?: unknown
  toolInput?: unknown
  toolResult?: unknown
  csp?: unknown
}): { ok: true; value: PresentMcpApp } | { ok: false; error: string } {
  const title = typeof args.title === 'string' ? args.title.trim() : ''
  if (!title || title.length > MCP_APP_MAX_TITLE_CHARS) {
    return { ok: false, error: `mcp-app 需要 1–${MCP_APP_MAX_TITLE_CHARS} 字的 title` }
  }
  if (!isValidMcpAppUri(args.resourceUri)) {
    return { ok: false, error: 'mcp-app 需要合法的 ui:// resourceUri' }
  }
  const summary =
    typeof args.summary === 'string' && args.summary.trim()
      ? args.summary.trim().slice(0, MCP_APP_MAX_SUMMARY_CHARS)
      : undefined
  let html: string | undefined
  if (args.html !== undefined) {
    if (typeof args.html !== 'string' || !args.html.trim()) {
      return { ok: false, error: 'mcp-app html 若提供则须为非空字符串' }
    }
    if (utf8Bytes(args.html) > MCP_APP_MAX_HTML_BYTES) {
      return { ok: false, error: `mcp-app html 超过 ${MCP_APP_MAX_HTML_BYTES / 1024}KiB 上限` }
    }
    html = args.html
  }
  const toolName = typeof args.toolName === 'string' && args.toolName.trim() ? args.toolName.trim().slice(0, 120) : undefined
  const toolInput =
    args.toolInput && typeof args.toolInput === 'object' && !Array.isArray(args.toolInput)
      ? (args.toolInput as Record<string, unknown>)
      : undefined
  const toolResult =
    args.toolResult && typeof args.toolResult === 'object' && !Array.isArray(args.toolResult)
      ? (args.toolResult as McpAppToolResultPayload)
      : undefined
  const csp = sanitizeMcpAppCsp(args.csp)
  const id = `present-mcp-app-${stableHash(JSON.stringify({ title, resourceUri: args.resourceUri, toolName, toolInput }))}`
  return {
    ok: true,
    value: {
      schemaVersion: 1,
      kind: 'mcp-app',
      id,
      title,
      ...(summary ? { summary } : {}),
      resourceUri: args.resourceUri,
      ...(html ? { html } : {}),
      ...(toolName ? { toolName } : {}),
      ...(toolInput ? { toolInput } : {}),
      ...(toolResult ? { toolResult } : {}),
      ...(csp ? { csp } : {}),
    },
  }
}
