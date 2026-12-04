import { describe, expect, it, vi } from 'vitest'
import {
  buildMcpAppCsp,
  buildMcpAppDocument,
  createMcpAppBridge,
  extractGuestMessageText,
  isSafeExternalHttpUrl,
} from './mcp-app-host.js'

describe('mcp-app-host', () => {
  it('builds strict default CSP and only allows validated https origins', () => {
    const strict = buildMcpAppCsp()
    expect(strict).toContain("connect-src 'none'")
    expect(strict).toContain("frame-src 'none'")
    expect(strict).toContain("base-uri 'none'")

    const extended = buildMcpAppCsp({
      connectDomains: ['https://api.montree.dev', 'http://evil.local'],
      resourceDomains: ['https://cdn.montree.dev'],
    })
    expect(extended).toContain('connect-src https://api.montree.dev')
    expect(extended).not.toContain('evil.local')
    expect(extended).toContain('https://cdn.montree.dev')
  })

  it('wraps guest HTML with host CSP before any guest script and strips hostile meta/base', () => {
    const doc = buildMcpAppDocument(
      '<html><head><base href="https://evil.com"><meta http-equiv="Content-Security-Policy" content="default-src *"><script>window.x=1</script></head><body><div id="app"></div></body></html>',
      undefined,
      'dark',
    )
    expect(doc).toContain('<html data-theme="dark">')
    expect(doc).not.toContain('https://evil.com')
    expect(doc).not.toContain('default-src *')
    expect(doc.indexOf('Content-Security-Policy')).toBeLessThan(doc.indexOf('window.x=1'))
  })

  it('completes SEP-1865 handshake, pushes tool-input/result, proxies tools/call and blocks unsafe links', async () => {
    const sent: Array<Record<string, unknown>> = []
    const onInitialized = vi.fn()
    const onResize = vi.fn()
    const onGuestMessage = vi.fn()
    const onOpenLink = vi.fn()
    const onCallTool = vi.fn(async (name: string, args: Record<string, unknown>) => ({
      content: [{ type: 'text', text: `${name}:${JSON.stringify(args)}` }],
    }))

    const bridge = createMcpAppBridge({
      hostName: 'Montree',
      hostVersion: '1.0.0',
      getHostContext: () => ({
        theme: 'dark',
        displayMode: 'inline',
        availableDisplayModes: ['inline', 'fullscreen'],
      }),
      toolInput: { query: 'hello' },
      toolResult: { structuredContent: { count: 3 } },
      postToGuest: (m) => sent.push(m),
      onInitialized,
      onResize,
      onGuestMessage,
      onOpenLink,
      onCallTool,
    })

    // 1. ui/initialize
    expect(bridge.handleMessage({ jsonrpc: '2.0', id: 1, method: 'ui/initialize', params: {} })).toBe(true)
    expect(sent[0]).toMatchObject({
      jsonrpc: '2.0',
      id: 1,
      result: {
        protocolVersion: '2026-01-26',
        hostContext: { theme: 'dark', displayMode: 'inline' },
      },
    })

    // 2. ui/notifications/initialized -> host pushes tool-input & tool-result
    bridge.handleMessage({ jsonrpc: '2.0', method: 'ui/notifications/initialized' })
    expect(onInitialized).toHaveBeenCalledTimes(1)
    expect(sent[1]).toEqual({
      jsonrpc: '2.0',
      method: 'ui/notifications/tool-input',
      params: { arguments: { query: 'hello' } },
    })
    expect(sent[2]).toEqual({
      jsonrpc: '2.0',
      method: 'ui/notifications/tool-result',
      params: { structuredContent: { count: 3 } },
    })

    // 3. ui/notifications/size-changed -> clamped height
    bridge.handleMessage({ jsonrpc: '2.0', method: 'ui/notifications/size-changed', params: { height: 420 } })
    expect(onResize).toHaveBeenCalledWith(420)

    // 4. ui/open-link blocks javascript: and allows https:
    bridge.handleMessage({ jsonrpc: '2.0', id: 2, method: 'ui/open-link', params: { url: 'javascript:alert(1)' } })
    expect(onOpenLink).not.toHaveBeenCalled()
    expect(sent.at(-1)).toMatchObject({ id: 2, error: { code: -32602 } })

    bridge.handleMessage({ jsonrpc: '2.0', id: 3, method: 'ui/open-link', params: { url: 'https://example.com' } })
    await Promise.resolve()
    expect(onOpenLink).toHaveBeenCalledWith('https://example.com')

    // 5. ui/message extracts text
    bridge.handleMessage({
      jsonrpc: '2.0',
      id: 4,
      method: 'ui/message',
      params: { content: [{ type: 'text', text: '继续分析第二项' }] },
    })
    expect(onGuestMessage).toHaveBeenCalledWith('继续分析第二项')

    // 6. tools/call proxy
    bridge.handleMessage({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: { name: 'montree_read', arguments: { scope: 'toc' } },
    })
    await Promise.resolve()
    expect(onCallTool).toHaveBeenCalledWith('montree_read', { scope: 'toc' })
    expect(sent.at(-1)).toMatchObject({
      jsonrpc: '2.0',
      id: 5,
      result: { content: [{ type: 'text', text: 'montree_read:{"scope":"toc"}' }] },
    })

    // 7. host-context-changed notification
    bridge.notifyHostContextChanged({ theme: 'sepia' })
    expect(sent.at(-1)).toEqual({
      jsonrpc: '2.0',
      method: 'ui/notifications/host-context-changed',
      params: { theme: 'sepia' },
    })
  })

  it('validates safe URLs and guest message shapes', () => {
    expect(isSafeExternalHttpUrl('https://montree.app')).toBe(true)
    expect(isSafeExternalHttpUrl('file:///etc/passwd')).toBe(false)
    expect(extractGuestMessageText({ content: '直传文本' })).toBe('直传文本')
    expect(extractGuestMessageText({ content: { text: '对象文本' } })).toBe('对象文本')
  })
})
