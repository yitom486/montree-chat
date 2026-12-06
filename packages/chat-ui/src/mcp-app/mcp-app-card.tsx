import { useEffect, useMemo, useRef, useState } from 'react'
import { AppWindow, Loader2, RotateCcw, Send } from 'lucide-react'
import type {
  McpAppHostContext,
  McpAppTheme,
  McpAppToolResultPayload,
  PresentMcpApp,
} from '@yitom/contracts'
import {
  ARTIFACT_HEIGHT_MAX,
  ARTIFACT_HEIGHT_MIN,
  registerArtifactThemeParticipant,
} from '../artifacts/artifact-frame.js'
import { ArtifactZoomSurface, useArtifactZoom } from '../artifacts/artifact-zoom-surface.js'
import { BeuiAgentProgress } from '../primitives/BeuiAgentProgress.js'
import { Button } from '../primitives/button.js'
import { cn } from '../primitives/cn.js'
import type { GenerativeSubmitPayload } from '@yitom/chat-core'
import {
  RESULT_CARD_HEADER,
  RESULT_CARD_ICON,
  RESULT_CARD_SUMMARY,
  resultCardClassName,
} from '../primitives/result-card.js'
import { buildMcpAppDocument, createMcpAppBridge } from './mcp-app-host.js'
import { useChatUiContext } from '../chat/chat-ui-context.js'

export const MCP_APP_INITIAL_HEIGHT = 360
export const MCP_APP_MAX_INLINE_HEIGHT = 680

export interface McpAppCardProps {
  result: PresentMcpApp
  threadId?: string
  prompting?: boolean
  colorScheme?: McpAppTheme
  /** 当 PresentMcpApp 未内联 html 时，由宿主按 `ui://` URI 懒读取资源内容 */
  onReadResource?: (resourceUri: string) => Promise<{ html: string; csp?: PresentMcpApp['csp'] }>
  /** 可选：允许 MCP App 反向调用宿主批准的 MCP 工具 */
  onCallTool?: (name: string, args: Record<string, unknown>) => Promise<McpAppToolResultPayload>
  /** 可选：在宿主安全浏览器/阅读器中打开 http/https 链接 */
  onOpenLink?: (url: string) => void | Promise<void>
  /** 可选：应用内用户触发 `ui/message` 经确认后回传会话 */
  onSubmit?: (payload: GenerativeSubmitPayload) => void | Promise<void>
  /** 可选：同步应用上下文更新 */
  onUpdateModelContext?: (params: Record<string, unknown>) => void
  className?: string
}

function McpAppFrameSurface({
  result,
  html,
  csp,
  colorScheme = 'light',
  rerunNonce,
  onGuestMessage,
  onOpenLink,
  onCallTool,
  onUpdateModelContext,
  onConnected,
}: {
  result: PresentMcpApp
  html: string
  csp?: PresentMcpApp['csp']
  colorScheme?: McpAppTheme
  rerunNonce: number
  onGuestMessage: (text: string) => void
  onOpenLink?: (url: string) => void | Promise<void>
  onCallTool?: (name: string, args: Record<string, unknown>) => Promise<McpAppToolResultPayload>
  onUpdateModelContext?: (params: Record<string, unknown>) => void
  onConnected: () => void
}) {
  const frameRef = useRef<HTMLIFrameElement>(null)
  const zoom = useArtifactZoom()
  const zoomRef = useRef(zoom)
  zoomRef.current = zoom

  const themeRef = useRef<McpAppTheme>(colorScheme)
  themeRef.current = colorScheme

  const callbacksRef = useRef({
    onGuestMessage,
    onOpenLink,
    onCallTool,
    onUpdateModelContext,
    onConnected,
  })
  callbacksRef.current = {
    onGuestMessage,
    onOpenLink,
    onCallTool,
    onUpdateModelContext,
    onConnected,
  }

  const srcDoc = useMemo(
    () => buildMcpAppDocument(html, csp, themeRef.current),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [html, csp, rerunNonce],
  )

  const bridgeRef = useRef<ReturnType<typeof createMcpAppBridge> | null>(null)

  const hasOpenLink = Boolean(onOpenLink)
  const hasCallTool = Boolean(onCallTool)
  const hasUpdateModelContext = Boolean(onUpdateModelContext)

  useEffect(() => {
    const bridge = createMcpAppBridge({
      hostName: 'Montree',
      hostVersion: '1.0.0',
      getHostContext: (): McpAppHostContext => ({
        theme: themeRef.current,
        displayMode: 'inline',
        availableDisplayModes: ['inline', 'fullscreen'],
      }),
      toolInput: result.toolInput,
      toolResult: result.toolResult,
      postToGuest: (msg) => {
        try {
          frameRef.current?.contentWindow?.postMessage(msg, '*')
        } catch {
          // ignore detached frame
        }
      },
      onInitialized: () => callbacksRef.current.onConnected(),
      onResize: (heightPx) => {
        if (frameRef.current) {
          frameRef.current.style.height = `${Math.min(MCP_APP_MAX_INLINE_HEIGHT, Math.max(ARTIFACT_HEIGHT_MIN, heightPx))}px`
        }
      },
      onCloseZoom: () => zoomRef.current?.close(),
      onGuestMessage: (text) => callbacksRef.current.onGuestMessage(text),
      onOpenLink: hasOpenLink ? (url) => callbacksRef.current.onOpenLink?.(url) : undefined,
      onCallTool: hasCallTool
        ? (name, args) => callbacksRef.current.onCallTool!(name, args)
        : undefined,
      onUpdateModelContext: hasUpdateModelContext
        ? (params) => callbacksRef.current.onUpdateModelContext?.(params)
        : undefined,
      minHeight: ARTIFACT_HEIGHT_MIN,
      maxHeight: ARTIFACT_HEIGHT_MAX,
    })
    bridgeRef.current = bridge

    const onMessage = (event: MessageEvent) => {
      if (!frameRef.current?.contentWindow || event.source !== frameRef.current.contentWindow) return
      bridge.handleMessage(event.data)
    }
    window.addEventListener('message', onMessage)
    return () => {
      window.removeEventListener('message', onMessage)
      bridge.teardown()
      bridgeRef.current = null
    }
  }, [result.toolInput, result.toolResult, rerunNonce, hasOpenLink, hasCallTool, hasUpdateModelContext])

  useEffect(() => {
    bridgeRef.current?.notifyHostContextChanged({ theme: colorScheme })
  }, [colorScheme])

  useEffect(() => {
    return registerArtifactThemeParticipant(async (theme) => {
      bridgeRef.current?.notifyHostContextChanged({ theme })
    })
  }, [])

  return (
    <iframe
      ref={frameRef}
      title={result.title}
      sandbox="allow-scripts"
      srcDoc={srcDoc}
      data-testid="mcp-app-frame"
      data-resource-uri={result.resourceUri}
      style={{ height: MCP_APP_INITIAL_HEIGHT }}
      className="block w-full rounded-lg border border-border/50 bg-background"
    />
  )
}

/**
 * MCP Apps (SEP-1865) 宿主交互卡片：
 * 承载任意 `ui://` 资源（`text/html;profile=mcp-app`），通过沙箱 iframe + JSON-RPC 2.0
 * 双向桥接支持工具输入/结果推送、实时主题同步、链接安全打开、工具代理调用与人工确认回传。
 */
export function McpAppCard({
  result,
  threadId = '',
  prompting,
  colorScheme = 'light',
  onReadResource,
  onCallTool,
  onOpenLink,
  onSubmit,
  onUpdateModelContext,
  className,
}: McpAppCardProps) {
  const { onLinkClick, cardHostBridge } = useChatUiContext()
  const resolvedOnOpenLink = useMemo<((url: string) => void | Promise<void>) | undefined>(
    () =>
      onOpenLink ??
      (cardHostBridge?.onOpenLink
        ? (url) => {
            void cardHostBridge.onOpenLink!(url)
          }
        : onLinkClick
          ? (url) => {
              onLinkClick(url)
            }
          : undefined),
    [cardHostBridge, onLinkClick, onOpenLink],
  )
  const resolvedOnCallTool = useMemo<
    ((name: string, args: Record<string, unknown>) => Promise<McpAppToolResultPayload>) | undefined
  >(
    () =>
      onCallTool ??
      (cardHostBridge?.onCallTool
        ? async (name, args) => {
            const res = await cardHostBridge.onCallTool!({
              cardId: result.id,
              kind: 'mcp-app',
              toolName: name,
              args,
              threadId,
            })
            return res && typeof res === 'object'
              ? (res as McpAppToolResultPayload)
              : { content: [{ type: 'text', text: String(res ?? '') }] }
          }
        : undefined),
    [cardHostBridge, onCallTool, result.id, threadId],
  )
  const resolvedOnUpdateModelContext = useMemo<
    ((params: Record<string, unknown>) => void) | undefined
  >(
    () =>
      onUpdateModelContext || cardHostBridge?.onUpdateModelContext
        ? (params) => {
            onUpdateModelContext?.(params)
            cardHostBridge?.onUpdateModelContext?.({
              cardId: result.id,
              kind: 'mcp-app',
              title: result.title,
              state: params,
              summary: typeof params.summary === 'string' ? params.summary : undefined,
              updatedAt: Date.now(),
            })
          }
        : undefined,
    [cardHostBridge, onUpdateModelContext, result.id, result.title],
  )

  const [resolvedHtml, setResolvedHtml] = useState<string | null>(result.html ?? null)
  const [resolvedCsp, setResolvedCsp] = useState<PresentMcpApp['csp']>(result.csp)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [connected, setConnected] = useState(false)
  const [rerunNonce, setRerunNonce] = useState(0)
  const [draftMessage, setDraftMessage] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const sendingRef = useRef(false)

  useEffect(() => {
    if (result.html) {
      setResolvedHtml(result.html)
      setResolvedCsp(result.csp)
      setLoadError(null)
      return
    }
    if (!onReadResource) {
      setResolvedHtml(null)
      setLoadError(`无法加载 ${result.resourceUri}：宿主未注入资源读取能力`)
      return
    }
    let cancelled = false
    setLoadError(null)
    setResolvedHtml(null)
    void onReadResource(result.resourceUri)
      .then((res) => {
        if (cancelled) return
        setResolvedHtml(res.html)
        setResolvedCsp(res.csp ?? result.csp)
      })
      .catch((error) => {
        if (cancelled) return
        setLoadError(error instanceof Error ? error.message : '加载 MCP App 资源失败')
      })
    return () => {
      cancelled = true
    }
  }, [result.html, result.resourceUri, result.csp, onReadResource, rerunNonce])

  const confirmSend = async () => {
    if (!draftMessage || prompting || sendingRef.current || !onSubmit) return
    sendingRef.current = true
    setSending(true)
    setSendError(null)
    const displayText = `来自应用「${result.title}」的请求：${draftMessage}`
    const promptText = [
      `[mcp-app-message resultId=${result.id} resourceUri=${result.resourceUri}]`,
      `用户已确认来自 MCP App「${result.title}」的消息：`,
      draftMessage,
      '请在当前会话中继续回复。',
    ].join('\n')
    try {
      await onSubmit({
        resultId: result.id,
        threadId,
        title: result.title,
        selections: { message: draftMessage },
        displayText,
        promptText,
      })
      setDraftMessage(null)
    } catch {
      setSendError('发送失败，请重试')
    } finally {
      sendingRef.current = false
      setSending(false)
    }
  }

  return (
    <div
      className={cn('@container', resultCardClassName(className))}
      data-testid="mcp-app-card"
      data-present-id={result.id}
    >
      <div className={RESULT_CARD_HEADER}>
        <div className="flex min-w-0 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <div className={RESULT_CARD_ICON}>
              <AppWindow className="size-3.5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <h4 className="truncate text-xs font-semibold tracking-tight text-foreground">{result.title}</h4>
                <span
                  className={cn(
                    'shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-medium',
                    connected
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                      : 'border-border/60 bg-muted/50 text-muted-foreground',
                  )}
                  data-testid="mcp-app-status"
                >
                  {connected ? 'MCP App 已连接' : 'MCP App'}
                </span>
              </div>
              <p className={RESULT_CARD_SUMMARY}>
                {result.summary ? result.summary : result.resourceUri}
              </p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-6 shrink-0 gap-1 px-1.5 text-[11px] text-muted-foreground hover:text-foreground"
            onClick={() => {
              setConnected(false)
              setRerunNonce((n) => n + 1)
            }}
            title="重新加载应用"
          >
            <RotateCcw className="size-3" />
            <span>重载</span>
          </Button>
        </div>
      </div>

      <div className="min-w-0 space-y-2 p-2.5">
        {loadError ? (
          <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive" role="alert">
            {loadError}
          </div>
        ) : resolvedHtml == null ? (
          <div className="rounded-lg border border-border/50 bg-muted/20 px-3 py-4">
            <BeuiAgentProgress label={`正在加载 ${result.resourceUri}…`} elapsedSeconds={null} />
          </div>
        ) : (
          <ArtifactZoomSurface title={result.title}>
            <McpAppFrameSurface
              key={`${result.id}:${rerunNonce}`}
              result={result}
              html={resolvedHtml}
              csp={resolvedCsp}
              colorScheme={colorScheme}
              rerunNonce={rerunNonce}
              onGuestMessage={(text) => setDraftMessage(text)}
              onOpenLink={resolvedOnOpenLink}
              onCallTool={resolvedOnCallTool}
              onUpdateModelContext={resolvedOnUpdateModelContext}
              onConnected={() => setConnected(true)}
            />
          </ArtifactZoomSurface>
        )}

        {draftMessage ? (
          <div
            className="rounded-lg border border-primary/30 bg-primary/5 p-2.5 text-xs"
            data-testid="mcp-app-message-draft"
          >
            <p className="font-medium text-foreground">应用请求发送以下消息给助手：</p>
            <p className="mt-1 whitespace-pre-wrap break-words text-[11px] text-muted-foreground">{draftMessage}</p>
            {sendError ? <p className="mt-1 text-[11px] text-destructive">{sendError}</p> : null}
            <div className="mt-2 flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                className="h-7 gap-1 px-2.5 text-[11px]"
                disabled={Boolean(prompting) || sending || !onSubmit}
                aria-busy={sending || undefined}
                title={prompting ? '助手回复中，请稍候' : '确认发送'}
                onClick={() => void confirmSend()}
              >
                {sending ? (
                  <Loader2 className="size-3 animate-spin motion-reduce:animate-none" />
                ) : (
                  <Send className="size-3" />
                )}
                <span>{sending ? '发送中…' : '确认发送'}</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-[11px]"
                onClick={() => setDraftMessage(null)}
              >
                取消
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  )
}
