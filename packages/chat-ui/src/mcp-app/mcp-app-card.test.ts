// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PresentMcpApp } from '@yitom/contracts'
import { ChatUiProvider } from '../chat/chat-ui-context.js'
import { McpAppCard } from './mcp-app-card.js'

;(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true

function makeAppResult(overrides: Partial<PresentMcpApp> = {}): PresentMcpApp {
  return {
    schemaVersion: 1,
    kind: 'mcp-app',
    id: 'present-mcp-app-test01',
    title: '文档结构浏览器',
    summary: 'SEP-1865 交互应用',
    resourceUri: 'ui://montree/structure-explorer',
    html: '<div id="app">ready</div>',
    toolName: 'inspect_structure',
    toolInput: { depth: 2 },
    toolResult: { structuredContent: { chapters: 4 } },
    ...overrides,
  }
}

describe('McpAppCard', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    container.remove()
  })

  it('mounts sandboxed iframe with inline html and enforces allow-scripts only', () => {
    act(() => {
      root.render(createElement(McpAppCard, { result: makeAppResult(), colorScheme: 'dark' }))
    })
    const card = container.querySelector('[data-testid="mcp-app-card"]')
    expect(card).not.toBeNull()
    expect(card?.textContent).toContain('文档结构浏览器')
    const iframe = container.querySelector('iframe[data-testid="mcp-app-frame"]') as HTMLIFrameElement
    expect(iframe).not.toBeNull()
    expect(iframe.getAttribute('sandbox')).toBe('allow-scripts')
    expect(iframe.getAttribute('srcdoc')).toContain('data-theme="dark"')
    expect(iframe.getAttribute('srcdoc')).toContain('Content-Security-Policy')
  })

  it('lazily loads html via onReadResource when html is not pre-inlined', async () => {
    const onReadResource = vi.fn(async (uri: string) => ({
      html: `<p>loaded from ${uri}</p>`,
    }))
    await act(async () => {
      root.render(
        createElement(McpAppCard, {
          result: makeAppResult({ html: undefined }),
          onReadResource,
        }),
      )
      await Promise.resolve()
    })
    expect(onReadResource).toHaveBeenCalledWith('ui://montree/structure-explorer')
    const iframe = container.querySelector('iframe[data-testid="mcp-app-frame"]') as HTMLIFrameElement
    expect(iframe).not.toBeNull()
    expect(iframe.getAttribute('srcdoc')).toContain('loaded from ui://montree/structure-explorer')
  })

  it('shows human confirmation banner on guest ui/message and submits when confirmed', async () => {
    const onSubmit = vi.fn()
    act(() => {
      root.render(
        createElement(McpAppCard, {
          result: makeAppResult(),
          threadId: 'thread-mcp',
          onSubmit,
        }),
      )
    })
    const iframe = container.querySelector('iframe[data-testid="mcp-app-frame"]') as HTMLIFrameElement
    const fakeWin = {} as Window
    Object.defineProperty(iframe, 'contentWindow', { value: fakeWin, configurable: true })

    // Re-trigger message listener using the fake iframe.contentWindow
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          source: fakeWin,
          data: {
            jsonrpc: '2.0',
            id: 11,
            method: 'ui/message',
            params: { content: '请帮我深入分析第 3 章' },
          },
        }),
      )
    })

    const draft = container.querySelector('[data-testid="mcp-app-message-draft"]')
    expect(draft).not.toBeNull()
    expect(draft?.textContent).toContain('请帮我深入分析第 3 章')
    expect(onSubmit).not.toHaveBeenCalled()

    const confirmBtn = Array.from(draft!.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('确认发送'),
    ) as HTMLButtonElement
    await act(async () => {
      confirmBtn.click()
    })
    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({
      resultId: 'present-mcp-app-test01',
      threadId: 'thread-mcp',
      selections: { message: '请帮我深入分析第 3 章' },
    })
  })

  it('falls back to ChatUiProvider cardHostBridge for openLink, callTool, and updateModelContext', async () => {
    const onOpenLink = vi.fn()
    const onCallTool = vi.fn(async () => ({ content: [{ type: 'text', text: 'bridge-ok' }] }))
    const onUpdateModelContext = vi.fn()

    act(() => {
      root.render(
        createElement(ChatUiProvider, {
          value: {
            cardHostBridge: {
              onOpenLink,
              onCallTool,
              onUpdateModelContext,
            },
          },
          children: createElement(McpAppCard, {
            result: makeAppResult(),
            threadId: 'th-mcp-bridge',
          }),
        }),
      )
    })

    const iframe = container.querySelector('iframe[data-testid="mcp-app-frame"]') as HTMLIFrameElement
    const fakeWin = { postMessage: vi.fn() } as unknown as Window
    Object.defineProperty(iframe, 'contentWindow', { value: fakeWin, configurable: true })

    await act(async () => {
      window.dispatchEvent(
        new MessageEvent('message', {
          source: fakeWin,
          data: {
            jsonrpc: '2.0',
            id: 21,
            method: 'ui/open-link',
            params: { url: 'https://example.com/docs' },
          },
        }),
      )
      window.dispatchEvent(
        new MessageEvent('message', {
          source: fakeWin,
          data: {
            jsonrpc: '2.0',
            id: 22,
            method: 'ui/update-model-context',
            params: { summary: '第 4 章节点', chapter: 4 },
          },
        }),
      )
      window.dispatchEvent(
        new MessageEvent('message', {
          source: fakeWin,
          data: {
            jsonrpc: '2.0',
            id: 23,
            method: 'tools/call',
            params: { name: 'doc.lookup', arguments: { id: 'c4' } },
          },
        }),
      )
      await Promise.resolve()
    })

    expect(onOpenLink).toHaveBeenCalledWith('https://example.com/docs')
    expect(onUpdateModelContext).toHaveBeenCalledWith(
      expect.objectContaining({
        cardId: 'present-mcp-app-test01',
        kind: 'mcp-app',
        title: '文档结构浏览器',
        summary: '第 4 章节点',
      }),
    )
    expect(onCallTool).toHaveBeenCalledWith(
      expect.objectContaining({
        cardId: 'present-mcp-app-test01',
        kind: 'mcp-app',
        toolName: 'doc.lookup',
        args: { id: 'c4' },
        threadId: 'th-mcp-bridge',
      }),
    )
  })

  it('rebinds bridge capabilities when onCallTool is added dynamically after mount', async () => {
    act(() => {
      root.render(createElement(McpAppCard, { result: makeAppResult() }))
    })
    const onCallTool = vi.fn(async () => ({ content: [{ type: 'text', text: 'late-ok' }] }))
    act(() => {
      root.render(createElement(McpAppCard, { result: makeAppResult(), onCallTool }))
    })
    const iframe = container.querySelector('iframe[data-testid="mcp-app-frame"]') as HTMLIFrameElement
    const fakeWin = { postMessage: vi.fn() } as unknown as Window
    Object.defineProperty(iframe, 'contentWindow', { value: fakeWin, configurable: true })

    await act(async () => {
      window.dispatchEvent(
        new MessageEvent('message', {
          source: fakeWin,
          data: { jsonrpc: '2.0', id: 31, method: 'tools/call', params: { name: 'late.tool', arguments: {} } },
        }),
      )
      await Promise.resolve()
    })
    expect(onCallTool).toHaveBeenCalledWith('late.tool', {})
  })
})
