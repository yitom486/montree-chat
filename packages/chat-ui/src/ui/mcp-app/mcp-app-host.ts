import {
  MCP_APP_PROTOCOL_VERSION,
  sanitizeMcpAppCsp,
  type McpAppCspConfig,
  type McpAppHostContext,
  type McpAppTheme,
  type McpAppToolResultPayload,
} from '@yitom/contracts'
import {
  ARTIFACT_HEIGHT_EPSILON_PX,
  ARTIFACT_HEIGHT_MAX,
  ARTIFACT_HEIGHT_MIN,
  ARTIFACT_HEIGHT_MIN_INTERVAL_MS,
} from '../artifact-frame.js'

export const MCP_APP_MAX_MESSAGE_BYTES = 32 * 1024

export interface JsonRpcRequest {
  jsonrpc: '2.0'
  id?: string | number | null
  method: string
  params?: Record<string, unknown>
}

export interface JsonRpcResponse {
  jsonrpc: '2.0'
  id: string | number | null
  result?: unknown
  error?: { code: number; message: string; data?: unknown }
}

function stripHostileHead(html: string): string {
  return html.replace(/<base\b[^>]*>/gi, '').replace(/<meta\b[^>]*>/gi, '')
}

export function buildMcpAppCsp(rawCsp?: McpAppCspConfig): string {
  const csp = sanitizeMcpAppCsp(rawCsp)
  const connect = csp?.connectDomains?.length ? csp.connectDomains.join(' ') : "'none'"
  const extraRes = csp?.resourceDomains?.length ? ` ${csp.resourceDomains.join(' ')}` : ''
  return (
    `default-src 'none'; ` +
    `script-src 'unsafe-inline'${extraRes}; ` +
    `style-src 'unsafe-inline'${extraRes}; ` +
    `img-src data:${extraRes}; ` +
    `font-src data:${extraRes}; ` +
    `connect-src ${connect}; ` +
    `object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none';`
  )
}

const MCP_APP_BASE_THEME_CSS =
  ':root,[data-theme="light"]{color-scheme:light;--mcp-bg:#ffffff;--mcp-fg:#18181b;--mcp-muted:#71717a;--mcp-border:#e4e4e7;--mcp-card:#fafafa;--mcp-primary:#2563eb}' +
  '[data-theme="dark"]{color-scheme:dark;--mcp-bg:#09090b;--mcp-fg:#f4f4f5;--mcp-muted:#a1a1aa;--mcp-border:#27272a;--mcp-card:#18181b;--mcp-primary:#60a5fa}' +
  '[data-theme="sepia"]{color-scheme:light;--mcp-bg:#f8f3e8;--mcp-fg:#2d261e;--mcp-muted:#736757;--mcp-border:#dfd4be;--mcp-card:#f2ead9;--mcp-primary:#9a5b13}' +
  'html,body{margin:0;background:var(--mcp-bg);color:var(--mcp-fg);font-family:system-ui,-apple-system,sans-serif}'

function buildAutoHeightScript(): string {
  return `<script>(function(){var last=0;function report(){try{var now=Date.now();if(now-last<${ARTIFACT_HEIGHT_MIN_INTERVAL_MS})return;last=now;var h=document.documentElement?document.documentElement.scrollHeight:0;if(h>0){parent.postMessage({jsonrpc:"2.0",method:"ui/notifications/size-changed",params:{height:h}},"*")}}catch(e){}}window.addEventListener("message",function(e){var d=e.data;if(e.source!==parent||!d||d.jsonrpc!=="2.0")return;if(d.method==="ui/notifications/host-context-changed"&&d.params&&typeof d.params.theme==="string"){document.documentElement.dataset.theme=d.params.theme}});document.addEventListener("keydown",function(e){if(e.key==="Escape"){parent.postMessage({jsonrpc:"2.0",method:"ui/notifications/close-zoom",params:{}},"*")}},true);try{if("ResizeObserver" in window&&document.documentElement){new ResizeObserver(report).observe(document.documentElement)}window.addEventListener("load",report);setTimeout(report,300)}catch(e){}})();</script>`
}

/**
 * 将 `ui://` 资源 HTML 包装为受控 SEP-1865 沙箱文档：
 * 宿主 CSP 永远位于任何脚本之前，注入基础主题令牌与兜底尺寸上报。
 */
export function buildMcpAppDocument(
  html: string,
  csp?: McpAppCspConfig,
  theme: McpAppTheme = 'light',
): string {
  const cspMeta = `<meta http-equiv="Content-Security-Policy" content="${buildMcpAppCsp(csp)}">`
  const baseStyle = `<style data-mcp-host-theme="1">${MCP_APP_BASE_THEME_CSS}</style>`
  const helper = buildAutoHeightScript()
  const cleaned = stripHostileHead(html)

  const headAssets: string[] = []
  const extractAssets = (seg: string): string =>
    seg.replace(/<(style|script)\b[^>]*>([\s\S]*?)(<\/\1\s*>|$)/gi, (match) => {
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

  return (
    `<!DOCTYPE html><html data-theme="${theme}"><head><meta charset="utf-8">` +
    `${cspMeta}${baseStyle}${helper}${headAssets.join('')}</head><body>${bodyContent}</body></html>`
  )
}

export function isSafeExternalHttpUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false
  try {
    const parsed = new URL(raw)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}

export function extractGuestMessageText(params: Record<string, unknown> | undefined): string {
  if (!params) return ''
  const content = params.content
  if (typeof content === 'string') return content.trim()
  if (Array.isArray(content)) {
    return content
      .map((item) => {
        if (typeof item === 'string') return item
        if (item && typeof item === 'object' && typeof (item as Record<string, unknown>).text === 'string') {
          return (item as Record<string, unknown>).text as string
        }
        return ''
      })
      .filter(Boolean)
      .join('\n')
      .trim()
  }
  if (content && typeof content === 'object' && typeof (content as Record<string, unknown>).text === 'string') {
    return ((content as Record<string, unknown>).text as string).trim()
  }
  if (typeof params.text === 'string') return params.text.trim()
  return ''
}

export interface McpAppBridgeOptions {
  hostName?: string
  hostVersion?: string
  getHostContext: () => McpAppHostContext
  toolInput?: Record<string, unknown>
  toolResult?: McpAppToolResultPayload
  postToGuest: (message: Record<string, unknown>) => void
  onInitialized?: () => void
  onResize?: (heightPx: number) => void
  onCloseZoom?: () => void
  onGuestMessage?: (text: string) => void
  onOpenLink?: (url: string) => void | Promise<void>
  onUpdateModelContext?: (params: Record<string, unknown>) => void
  onCallTool?: (name: string, args: Record<string, unknown>) => Promise<McpAppToolResultPayload>
  minHeight?: number
  maxHeight?: number
}

/**
 * 纯 SEP-1865 JSON-RPC 2.0 宿主桥接器：
 * 负责握手、工具输入/结果推送、尺寸调整、链接安全校验、工具代理调用与消息上报。
 */
export function createMcpAppBridge(options: McpAppBridgeOptions) {
  const minHeight = options.minHeight ?? ARTIFACT_HEIGHT_MIN
  const maxHeight = options.maxHeight ?? ARTIFACT_HEIGHT_MAX
  let lastHeight = 0
  let lastResizeAt = 0

  const reply = (id: string | number | null, result: unknown) => {
    options.postToGuest({ jsonrpc: '2.0', id, result })
  }
  const replyError = (id: string | number | null, code: number, message: string) => {
    options.postToGuest({ jsonrpc: '2.0', id, error: { code, message } })
  }
  const notify = (method: string, params: Record<string, unknown>) => {
    options.postToGuest({ jsonrpc: '2.0', method, params })
  }

  const handleMessage = (data: unknown): boolean => {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return false
    const msg = data as Partial<JsonRpcRequest>
    if (msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return false
    try {
      if (new TextEncoder().encode(JSON.stringify(data)).byteLength > MCP_APP_MAX_MESSAGE_BYTES) {
        return false
      }
    } catch {
      return false
    }

    const hasId = msg.id !== undefined
    const reqId = msg.id ?? null
    const params =
      msg.params && typeof msg.params === 'object' && !Array.isArray(msg.params)
        ? (msg.params as Record<string, unknown>)
        : {}

    switch (msg.method) {
      case 'ui/initialize': {
        const hostContext = options.getHostContext()
        if (hasId) {
          reply(reqId, {
            protocolVersion: MCP_APP_PROTOCOL_VERSION,
            hostInfo: {
              name: options.hostName ?? 'Montree',
              version: options.hostVersion ?? '1.0.0',
            },
            hostCapabilities: {
              openLinks: options.onOpenLink ? {} : undefined,
              serverTools: options.onCallTool ? {} : undefined,
              message: options.onGuestMessage ? { text: {} } : undefined,
              updateModelContext: options.onUpdateModelContext ? { text: {} } : undefined,
            },
            hostContext,
          })
        }
        return true
      }

      case 'ui/notifications/initialized': {
        options.onInitialized?.()
        if (options.toolInput) {
          notify('ui/notifications/tool-input', { arguments: options.toolInput })
        }
        if (options.toolResult) {
          notify('ui/notifications/tool-result', options.toolResult as Record<string, unknown>)
        }
        return true
      }

      case 'ui/notifications/size-changed': {
        const rawHeight = typeof params.height === 'number' && Number.isFinite(params.height) ? params.height : 0
        if (rawHeight > 0) {
          const clamped = Math.min(maxHeight, Math.max(minHeight, Math.ceil(rawHeight)))
          const now = Date.now()
          if (
            Math.abs(clamped - lastHeight) > ARTIFACT_HEIGHT_EPSILON_PX &&
            (lastResizeAt === 0 || now - lastResizeAt >= ARTIFACT_HEIGHT_MIN_INTERVAL_MS)
          ) {
            lastHeight = clamped
            lastResizeAt = now
            options.onResize?.(clamped)
          }
        }
        return true
      }

      case 'ui/notifications/close-zoom': {
        options.onCloseZoom?.()
        return true
      }

      case 'ui/open-link': {
        const url = params.url
        if (!isSafeExternalHttpUrl(url)) {
          if (hasId) replyError(reqId, -32602, '仅允许打开 http/https 链接')
          return true
        }
        if (!options.onOpenLink) {
          if (hasId) replyError(reqId, -32601, '宿主未启用链接打开能力')
          return true
        }
        void Promise.resolve(options.onOpenLink(url))
          .then(() => {
            if (hasId) reply(reqId, {})
          })
          .catch((error) => {
            if (hasId) replyError(reqId, -32000, error instanceof Error ? error.message : '打开链接失败')
          })
        return true
      }

      case 'ui/message': {
        const text = extractGuestMessageText(params)
        if (!text) {
          if (hasId) replyError(reqId, -32602, '消息内容不能为空')
          return true
        }
        if (!options.onGuestMessage) {
          if (hasId) replyError(reqId, -32601, '宿主未启用消息回传能力')
          return true
        }
        options.onGuestMessage(text.slice(0, 1500))
        if (hasId) reply(reqId, {})
        return true
      }

      case 'ui/update-model-context': {
        options.onUpdateModelContext?.(params)
        if (hasId) reply(reqId, {})
        return true
      }

      case 'tools/call': {
        const name = typeof params.name === 'string' ? params.name.trim() : ''
        const args =
          params.arguments && typeof params.arguments === 'object' && !Array.isArray(params.arguments)
            ? (params.arguments as Record<string, unknown>)
            : {}
        if (!name) {
          if (hasId) replyError(reqId, -32602, '缺少工具名 name')
          return true
        }
        if (!options.onCallTool) {
          if (hasId) replyError(reqId, -32601, '宿主未启用 MCP 工具代理')
          return true
        }
        void options
          .onCallTool(name, args)
          .then((res) => {
            if (hasId) reply(reqId, res)
          })
          .catch((error) => {
            if (hasId) replyError(reqId, -32000, error instanceof Error ? error.message : '工具调用失败')
          })
        return true
      }

      default: {
        if (hasId) replyError(reqId, -32601, `不支持的方法：${msg.method}`)
        return true
      }
    }
  }

  return {
    handleMessage,
    notifyHostContextChanged: (context: Partial<McpAppHostContext>) => {
      notify('ui/notifications/host-context-changed', context as Record<string, unknown>)
    },
    notifyToolResult: (result: McpAppToolResultPayload) => {
      notify('ui/notifications/tool-result', result as Record<string, unknown>)
    },
    teardown: () => {
      notify('ui/resource-teardown', {})
    },
  }
}
